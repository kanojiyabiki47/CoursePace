import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI, ThinkingLevel, Type, type Schema } from '@google/genai';
import {
  normalizeRoomCode,
  StudyRoomError,
  StudyRoomStore,
  type CheerKind,
  type RoomPlaybackAction,
  type RoomReactionKind,
} from './serverRooms.ts';
import {
  MAX_COURSE_DAYS,
  MAX_VIDEO_MINUTES,
  buildChapterAlignedSlices,
  buildDayTimeSlices,
  extractJsonPayload,
  parseYouTubeChaptersText,
  parseYouTubeUrl,
  safeYouTubeThumbnailUrl,
  sanitizeId,
  sanitizeText,
  type YouTubeChapter,
} from './src/utils/courseMath.ts';
import {
  createSlidingRateLimiter,
  isSafeYouTubeFetchUrl,
  isSameOriginApiRequest,
  readBoundedText,
  securityHeadersMiddleware,
  verifyFirebaseBearerToken,
} from './serverSecurity.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
let FIREBASE_PROJECT_ID = '';
try {
  const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const rawCfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { projectId?: string };
    FIREBASE_PROJECT_ID = rawCfg.projectId || '';
  }
} catch {
  FIREBASE_PROJECT_ID = '';
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY_MISSING');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function fetchYouTubeMetadata(videoUrl: string, videoId: string | null) {
  let title = '';
  let channelName = '';
  const safeId = videoId && /^[a-zA-Z0-9_-]{6,20}$/.test(videoId) ? videoId : null;
  let thumbnailUrl = safeId ? `https://i.ytimg.com/vi/${safeId}/hqdefault.jpg` : '';
  let detectedDurationMinutes: number | null = null;
  let chapters: YouTubeChapter[] = [];

  if (!isSafeYouTubeFetchUrl(videoUrl)) {
    return { title, channelName, thumbnailUrl, detectedDurationMinutes, chapters };
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(videoUrl)}&format=json`;
    const oembedRes = await fetch(oembedUrl, {
      signal: controller.signal,
      redirect: 'error',
    });
    clearTimeout(timeout);
    if (oembedRes.ok) {
      const text = await readBoundedText(oembedRes, 64_000);
      const oembed = JSON.parse(text) as {
        title?: string;
        author_name?: string;
        thumbnail_url?: string;
      };
      title = sanitizeText(oembed.title || '', 180);
      channelName = sanitizeText(oembed.author_name || '', 120);
      if (oembed.thumbnail_url && /^https:\/\/(?:i\d?\.ytimg\.com|yt3\.ggpht\.com)\//i.test(oembed.thumbnail_url)) {
        thumbnailUrl = oembed.thumbnail_url.slice(0, 500);
      }
    }
  } catch {
    // oEmbed lookup failed or timed out; continue gracefully
  }

  if (safeId) {
    const watchTarget = `https://www.youtube.com/watch?v=${safeId}`;
    if (isSafeYouTubeFetchUrl(watchTarget)) {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 4500);
        const watchRes = await fetch(watchTarget, {
          signal: controller.signal,
          redirect: 'error',
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; CoursePace/1.0)',
            'Accept-Language': 'en-US,en;q=0.9',
          },
        });
        clearTimeout(timeout);
        if (watchRes.ok) {
          const html = await readBoundedText(watchRes, 1_500_000);
          const lengthMatch = html.match(/"lengthSeconds":"(\d+)"/);
          if (lengthMatch && lengthMatch[1]) {
            const secs = Number(lengthMatch[1]);
            if (Number.isFinite(secs) && secs >= 60) {
              detectedDurationMinutes = Math.max(
                10,
                Math.min(MAX_VIDEO_MINUTES, Math.round(secs / 60))
              );
            }
          }
          const descMatch = html.match(/"shortDescription":"((?:[^"\\]|\\.)*)"/);
          if (descMatch && descMatch[1]) {
            try {
              const decodedDesc = JSON.parse(`"${descMatch[1]}"`) as string;
              chapters = parseYouTubeChaptersText(
                decodedDesc,
                detectedDurationMinutes || undefined
              ).slice(0, 80);
            } catch {
              // ignore unparseable description escapes
            }
          }
          if (!title) {
            const titleMatch = html.match(/<title>(.*?)<\/title>/);
            if (titleMatch && titleMatch[1]) {
              title = sanitizeText(titleMatch[1].replace(/\s*-\s*YouTube\s*$/, ''), 180);
            }
          }
        }
      } catch {
        // HTML inspection is optional
      }
    }
  }

  return {
    title,
    channelName,
    thumbnailUrl,
    detectedDurationMinutes,
    chapters,
  };
}

function isTransientGeminiError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  if (
    message === 'GEMINI_API_KEY_MISSING' ||
    message.includes('403') ||
    message.includes('PERMISSION_DENIED') ||
    message.includes('API_KEY_INVALID')
  ) {
    return false;
  }
  return (
    message.includes('503') ||
    message.includes('UNAVAILABLE') ||
    message.includes('500') ||
    message.includes('INTERNAL') ||
    message.includes('429') ||
    message.includes('RESOURCE_EXHAUSTED') ||
    message.includes('DEADLINE_EXCEEDED') ||
    message.includes('ECONNRESET') ||
    message.includes('ETIMEDOUT') ||
    message.includes('fetch failed') ||
    message.includes('high demand')
  );
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateJsonWithFallback(
  ai: GoogleGenAI,
  contents: string,
  responseSchema: Schema
): Promise<string> {
  const attempts: Array<{ model: string; useLowThinking: boolean; delayMs: number }> = [
    { model: 'gemini-4-hydrogen', useLowThinking: true, delayMs: 0 },
    { model: 'gemini-3.5-flash-lite', useLowThinking: false, delayMs: 0 },
    { model: 'gemini-3.5-flash-lite', useLowThinking: false, delayMs: 800 },
  ];

  let lastError: unknown = null;

  for (const attempt of attempts) {
    if (attempt.delayMs > 0) {
      await sleep(attempt.delayMs);
    }
    try {
      const response = await ai.models.generateContent({
        model: attempt.model,
        contents,
        config: {
          responseMimeType: 'application/json',
          responseSchema,
          ...(attempt.useLowThinking
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
        },
      });
      const text = (response.text || '').trim();
      if (!text) {
        throw new Error('Empty response from Gemini API');
      }
      return extractJsonPayload(text);
    } catch (err) {
      lastError = err;
      if (!isTransientGeminiError(err)) {
        throw err;
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('AI service temporarily unavailable.');
}

function handleGeminiError(err: unknown, res: express.Response) {
  const message = err instanceof Error ? err.message : String(err);
  if (message === 'GEMINI_API_KEY_MISSING') {
    return res.status(503).json({
      error:
        'AI course generation requires a Gemini API key in Settings > Secrets. You can still inspect your link or explore the pre-built sample courses.',
    });
  }
  if (message.includes('403') || message.includes('PERMISSION_DENIED') || message.includes('API_KEY_INVALID')) {
    return res.status(403).json({
      error: 'Gemini API key permission error. Please check your key in Settings > Secrets.',
    });
  }
  if (message.includes('429') || message.includes('RESOURCE_EXHAUSTED')) {
    return res.status(429).json({
      error: 'Gemini API quota temporarily reached. Please try again in a moment.',
    });
  }
  if (message.includes('503') || message.includes('UNAVAILABLE') || message.includes('high demand')) {
    return res.status(503).json({
      error: 'The AI curriculum builder is temporarily busy. Please click Create Daily Course again in a few seconds.',
    });
  }
  console.error('Course generation error:', message);
  return res.status(500).json({
    error: 'Failed to generate course content. Please try again in a moment.',
  });
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(securityHeadersMiddleware);
  app.use(express.json({ limit: '512kb' }));

  const inspectLimiter = createSlidingRateLimiter(60_000, 60);
  const aiGenerationLimiter = createSlidingRateLimiter(60_000, 24);

  async function protectApiPost(
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) {
    if (!isSameOriginApiRequest(req)) {
      return res.status(403).json({ error: 'Cross-origin API requests are not permitted.' });
    }

    const clientIp = req.ip || 'local';
    const isAiCourseRoute = req.baseUrl.includes('/courses') || req.originalUrl.includes('/courses/');
    const limiter = isAiCourseRoute ? aiGenerationLimiter : inspectLimiter;
    const rate = limiter(clientIp);
    res.setHeader('X-RateLimit-Remaining', String(rate.remaining));
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      return res.status(429).json({
        error: 'Too many requests in a short window. Please wait a few seconds and try again.',
      });
    }

    const authHeader = req.get('authorization');
    if (authHeader && FIREBASE_PROJECT_ID) {
      try {
        await verifyFirebaseBearerToken(authHeader, FIREBASE_PROJECT_ID);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Invalid authentication token.';
        return res.status(401).json({ error: msg });
      }
    }

    return next();
  }

  const roomStore = new StudyRoomStore();
  const roomCreateLimiter = createSlidingRateLimiter(60_000, 15);
  const roomJoinLimiter = createSlidingRateLimiter(60_000, 30);

  app.use('/api/youtube', protectApiPost);
  app.use('/api/courses', protectApiPost);
  app.use('/api/rooms', (req, res, next) => {
    if (req.method === 'GET') {
      const rate = inspectLimiter(req.ip || 'local');
      if (!rate.allowed) {
        return res.status(429).json({ error: 'Too many room lookups. Please wait a moment.' });
      }
      return next();
    }
    return protectApiPost(req, res, next);
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  function sendRoomError(err: unknown, res: express.Response) {
    if (err instanceof StudyRoomError) {
      return res.status(err.status).json({ error: err.message, code: err.code });
    }
    console.error('Study room error:', err instanceof Error ? err.message : String(err));
    return res.status(500).json({ error: 'Unexpected study room error.' });
  }

  app.post('/api/rooms', (req, res) => {
    const rate = roomCreateLimiter(req.ip || 'local');
    if (!rate.allowed) {
      return res.status(429).json({ error: 'Too many rooms created recently. Please wait briefly.' });
    }
    try {
      const body =
        req.body && typeof req.body === 'object' && !Array.isArray(req.body)
          ? (req.body as Record<string, unknown>)
          : {};
      const result = roomStore.createRoom({
        hostName: typeof body.hostName === 'string' ? body.hostName : 'Host',
        passcode: typeof body.passcode === 'string' ? body.passcode : undefined,
        course: body.course,
        modules: body.modules,
        initialDay: typeof body.initialDay === 'number' ? body.initialDay : 1,
      });
      return res.status(201).json(result);
    } catch (err) {
      return sendRoomError(err, res);
    }
  });

  app.get('/api/rooms/:code', (req, res) => {
    try {
      const preview = roomStore.getRoomPreview(req.params.code);
      return res.json(preview);
    } catch (err) {
      return sendRoomError(err, res);
    }
  });

  app.post('/api/rooms/:code/join', (req, res) => {
    const rate = roomJoinLimiter(req.ip || 'local');
    if (!rate.allowed) {
      return res.status(429).json({ error: 'Too many join attempts. Please wait a few seconds.' });
    }
    try {
      const body =
        req.body && typeof req.body === 'object' && !Array.isArray(req.body)
          ? (req.body as Record<string, unknown>)
          : {};
      const result = roomStore.joinRoom({
        roomCode: req.params.code,
        memberName: typeof body.memberName === 'string' ? body.memberName : 'Friend',
        passcode: typeof body.passcode === 'string' ? body.passcode : undefined,
      });
      broadcastRoomState(result.roomCode, { type: 'room:state', room: result.room });
      return res.json(result);
    } catch (err) {
      return sendRoomError(err, res);
    }
  });

  app.post('/api/rooms/:code/leave', (req, res) => {
    try {
      const body =
        req.body && typeof req.body === 'object' && !Array.isArray(req.body)
          ? (req.body as Record<string, unknown>)
          : {};
      const memberId = typeof body.memberId === 'string' ? body.memberId : '';
      const memberToken = typeof body.memberToken === 'string' ? body.memberToken : '';
      const code = normalizeRoomCode(req.params.code);
      const outcome = roomStore.leaveRoom(code, memberId, memberToken);
      if (outcome.room) {
        broadcastRoomState(code, { type: 'room:state', room: outcome.room });
      }
      return res.json({ ok: true, roomDeleted: outcome.roomDeleted });
    } catch (err) {
      return sendRoomError(err, res);
    }
  });

  app.post('/api/youtube/inspect', async (req, res) => {
    try {
      const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body)
        ? (req.body as Record<string, unknown>)
        : {};
      const rawUrl = typeof body.url === 'string' ? body.url : '';
      const parsed = parseYouTubeUrl(rawUrl);
      if (!parsed.valid || !parsed.normalizedUrl) {
        return res.status(400).json({ error: parsed.error || 'Invalid YouTube link.' });
      }
      const meta = await fetchYouTubeMetadata(parsed.normalizedUrl, parsed.videoId);
      return res.json({
        videoId: parsed.videoId || parsed.playlistId || 'video',
        playlistId: parsed.playlistId,
        normalizedUrl: parsed.normalizedUrl,
        title: meta.title,
        channelName: meta.channelName,
        thumbnailUrl: meta.thumbnailUrl,
        detectedDurationMinutes: meta.detectedDurationMinutes,
        chapters: meta.chapters,
      });
    } catch (err) {
      console.error('YouTube inspect error:', err instanceof Error ? err.message : String(err));
      return res.status(500).json({ error: 'Unable to inspect YouTube link right now.' });
    }
  });

  app.post('/api/courses/generate', async (req, res) => {
    try {
      const rawBody =
        req.body && typeof req.body === 'object' && !Array.isArray(req.body)
          ? (req.body as Record<string, unknown>)
          : {};
      const rawYoutubeUrl = typeof rawBody.youtubeUrl === 'string' ? rawBody.youtubeUrl : '';
      const rawTitle = typeof rawBody.title === 'string' ? rawBody.title : '';
      const rawChannel = typeof rawBody.channelName === 'string' ? rawBody.channelName : '';
      const rawThumb = typeof rawBody.thumbnailUrl === 'string' ? rawBody.thumbnailUrl : '';
      const rawGoal = typeof rawBody.focusGoal === 'string' ? rawBody.focusGoal : '';
      const rawChapters = Array.isArray(rawBody.chapters)
        ? rawBody.chapters
            .filter(
              (ch): ch is YouTubeChapter =>
                Boolean(ch) &&
                typeof ch === 'object' &&
                typeof (ch as YouTubeChapter).title === 'string' &&
                typeof (ch as YouTubeChapter).startSeconds === 'number' &&
                Number.isFinite((ch as YouTubeChapter).startSeconds) &&
                (ch as YouTubeChapter).startSeconds >= 0
            )
            .slice(0, 80)
        : [];

      const parsed = parseYouTubeUrl(rawYoutubeUrl);
      if (!parsed.valid || !parsed.normalizedUrl) {
        return res.status(400).json({ error: parsed.error || 'Invalid YouTube URL.' });
      }

      const rawTotalMins = Number(rawBody.totalDurationMinutes);
      const rawPaceMins = Number(rawBody.dailyPaceMinutes);
      const totalDurationMinutes = Math.max(
        10,
        Math.min(MAX_VIDEO_MINUTES, Math.round(Number.isFinite(rawTotalMins) ? rawTotalMins : 60))
      );
      const dailyPaceMinutes = Math.max(
        15,
        Math.min(360, Math.round(Number.isFinite(rawPaceMins) ? rawPaceMins : 60))
      );

      const needsMetadataLookup = !rawTitle.trim() || !rawChannel.trim();
      const meta = needsMetadataLookup
        ? await fetchYouTubeMetadata(parsed.normalizedUrl, parsed.videoId)
        : { title: '', channelName: '', thumbnailUrl: '', detectedDurationMinutes: null, chapters: [] };

      const resolvedTitle =
        sanitizeText(rawTitle || meta.title || 'YouTube Skill Mastery Course', 180) ||
        'YouTube Skill Mastery Course';
      const resolvedChannel =
        sanitizeText(rawChannel || meta.channelName || 'YouTube Creator', 120) ||
        'YouTube Creator';
      const defaultThumb = parsed.videoId
        ? `https://i.ytimg.com/vi/${parsed.videoId}/hqdefault.jpg`
        : '';
      const resolvedThumb =
        safeYouTubeThumbnailUrl(rawThumb) ||
        safeYouTubeThumbnailUrl(meta.thumbnailUrl) ||
        defaultThumb;
      const focusGoal = sanitizeText(rawGoal, 300);

      const effectiveChapters = rawChapters.length >= 2 ? rawChapters : meta.chapters || [];
      const useChapterSplit = rawBody.alignChapters !== false && effectiveChapters.length >= 2;

      const slices = useChapterSplit
        ? buildChapterAlignedSlices(
            totalDurationMinutes,
            dailyPaceMinutes,
            effectiveChapters,
            MAX_COURSE_DAYS
          )
        : buildDayTimeSlices(totalDurationMinutes, dailyPaceMinutes, MAX_COURSE_DAYS).map((s) => ({
            ...s,
            chapterTitle: undefined as string | undefined,
            includedChapters: [] as string[],
          }));
      const deepLimit = slices.length <= 4 ? slices.length : 4;
      const usePhasedBlueprint = slices.length > 48;

      const ai = getGeminiClient();

      type GeneratedModuleItem = {
        dayNumber: number;
        title: string;
        summary: string;
        tasks: string[];
        keyConcepts: string[];
        studyNotes: string;
        quizQuestions: Array<{
          question: string;
          options: string[];
          correctIndex: number;
          explanation: string;
        }>;
      };

      type GeneratedPhaseItem = {
        startDay: number;
        endDay: number;
        title: string;
        summary: string;
        keyConcepts: string[];
        tasks: string[];
      };

      let generatedCourseTitle = resolvedTitle;
      let generatedCategory = 'Self-Paced Study';
      let generatedVideoSummary = '';
      let generatedMasterNotes = '';
      let generatedNextSteps: string[] = [];
      let genModules: GeneratedModuleItem[] = [];
      let genPhases: GeneratedPhaseItem[] = [];

      if (usePhasedBlueprint) {
        const remainingSlices = slices.slice(deepLimit);
        const targetPhaseCount = Math.min(24, Math.max(6, Math.ceil(remainingSlices.length / 20)));
        const daysPerPhase = Math.ceil(remainingSlices.length / targetPhaseCount);
        const phaseWindows: Array<{ startDay: number; endDay: number; hoursLabel: string }> = [];
        for (let i = 0; i < remainingSlices.length; i += daysPerPhase) {
          const chunk = remainingSlices.slice(i, i + daysPerPhase);
          const startD = chunk[0].dayNumber;
          const endD = chunk[chunk.length - 1].dayNumber;
          const startH = (chunk[0].startSeconds / 3600).toFixed(1);
          const endH = (chunk[chunk.length - 1].endSeconds / 3600).toFixed(1);
          phaseWindows.push({ startDay: startD, endDay: endD, hoursLabel: `${startH}h–${endH}h` });
        }

        const firstDaysText = slices
          .slice(0, deepLimit)
          .map(
            (s) =>
              `Day ${s.dayNumber}: ${Math.floor(s.startSeconds / 60)}m to ${Math.floor(s.endSeconds / 60)}m (${s.durationMinutes} min)`
          )
          .join('\n');

        const phaseText = phaseWindows
          .map((p) => `Days ${p.startDay}–${p.endDay} (${p.hoursLabel})`)
          .join('\n');

        const prompt = `You are an expert curriculum designer helping a student break down an ultra-long ${Math.round(totalDurationMinutes / 60)}-hour YouTube lecture into a structured daily learning course.

Video Title: "${resolvedTitle}"
Creator / Channel: "${resolvedChannel}"
YouTube URL: ${parsed.normalizedUrl}
Total Duration: ${totalDurationMinutes} minutes (${(totalDurationMinutes / 60).toFixed(1)} hours)
Daily Study Pace: ${dailyPaceMinutes} minutes/day (${slices.length} total days)
Student Focus Goal: ${focusGoal || 'Master the core skills step-by-step without burning out'}

Part A — Detailed Starting Days (Days 1–${deepLimit}):
${firstDaysText}

Part B — Curriculum Phases Covering Days ${deepLimit + 1}–${slices.length}:
${phaseText}

Return JSON with:
- courseTitle, category (1–2 words)
- videoSummary: 140–220 word executive summary covering the entire video's core thesis and structure
- masterStudyNotes: structured markdown master study notes (~220 words with headings and bullets) useful for studying and exams
- nextSteps: array of 4 concrete actionable follow-up study/project steps for after the course
- modules: detailed curriculum objects for Days 1..${deepLimit} (with title, summary, 3 tasks, 3-5 keyConcepts, 100-180 word markdown studyNotes, and 3 multiple-choice quizQuestions with 4 options, 0-based correctIndex, and explanation)
- phases: one object per phase window above (startDay, endDay, title, summary, 2-4 keyConcepts, and 3 concrete daily tasks reusable across days in that phase).`;

        const rawJson = await generateJsonWithFallback(ai, prompt, {
          type: Type.OBJECT,
          properties: {
            courseTitle: { type: Type.STRING },
            category: { type: Type.STRING },
            videoSummary: { type: Type.STRING },
            masterStudyNotes: { type: Type.STRING },
            nextSteps: { type: Type.ARRAY, items: { type: Type.STRING } },
            modules: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  dayNumber: { type: Type.INTEGER },
                  title: { type: Type.STRING },
                  summary: { type: Type.STRING },
                  tasks: { type: Type.ARRAY, items: { type: Type.STRING } },
                  keyConcepts: { type: Type.ARRAY, items: { type: Type.STRING } },
                  studyNotes: { type: Type.STRING },
                  quizQuestions: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        question: { type: Type.STRING },
                        options: { type: Type.ARRAY, items: { type: Type.STRING } },
                        correctIndex: { type: Type.INTEGER },
                        explanation: { type: Type.STRING },
                      },
                      required: ['question', 'options', 'correctIndex', 'explanation'],
                    },
                  },
                },
                required: [
                  'dayNumber',
                  'title',
                  'summary',
                  'tasks',
                  'keyConcepts',
                  'studyNotes',
                  'quizQuestions',
                ],
              },
            },
            phases: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  startDay: { type: Type.INTEGER },
                  endDay: { type: Type.INTEGER },
                  title: { type: Type.STRING },
                  summary: { type: Type.STRING },
                  keyConcepts: { type: Type.ARRAY, items: { type: Type.STRING } },
                  tasks: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
                required: ['startDay', 'endDay', 'title', 'summary', 'keyConcepts', 'tasks'],
              },
            },
          },
          required: ['courseTitle', 'category', 'videoSummary', 'masterStudyNotes', 'nextSteps', 'modules', 'phases'],
        });

        const parsedRes = JSON.parse(rawJson) as {
          courseTitle?: string;
          category?: string;
          videoSummary?: string;
          masterStudyNotes?: string;
          nextSteps?: string[];
          modules?: GeneratedModuleItem[];
          phases?: GeneratedPhaseItem[];
        };
        generatedCourseTitle = parsedRes.courseTitle || resolvedTitle;
        generatedCategory = parsedRes.category || 'Self-Paced Study';
        generatedVideoSummary = parsedRes.videoSummary || '';
        generatedMasterNotes = parsedRes.masterStudyNotes || '';
        generatedNextSteps = Array.isArray(parsedRes.nextSteps) ? parsedRes.nextSteps : [];
        genModules = Array.isArray(parsedRes.modules) ? parsedRes.modules : [];
        genPhases = Array.isArray(parsedRes.phases) ? parsedRes.phases : [];
      } else {
        const sliceText = slices
          .map((s) => {
            const chHint =
              s.includedChapters.length > 0
                ? ` · Chapters: ${s.includedChapters.slice(0, 3).join(', ')}`
                : '';
            return `Day ${s.dayNumber}: ${Math.floor(s.startSeconds / 60)}m to ${Math.floor(s.endSeconds / 60)}m (${s.durationMinutes} min)${chHint}`;
          })
          .join('\n');

        const prompt = `You are an expert curriculum designer helping a student break down a long YouTube video into a structured, bite-sized daily learning course.

Video Title: "${resolvedTitle}"
Creator / Channel: "${resolvedChannel}"
YouTube URL: ${parsed.normalizedUrl}
Total Duration: ${totalDurationMinutes} minutes (${(totalDurationMinutes / 60).toFixed(1)} hours)
Daily Study Pace: ${dailyPaceMinutes} minutes/day
Student Focus Goal: ${focusGoal || 'Master the core skills step-by-step without burning out'}

Daily Time Slices (${slices.length} days total):
${sliceText}

Create a clear, progressive day-by-day curriculum matching ALL ${slices.length} days.
Rules:
1. Classify the course into a concise 1-2 word category (e.g., "Web Development", "Data Science", "Mathematics", "Design", "Languages", "Systems Engineering").
2. Provide videoSummary (140–220 words summarizing the entire video's core ideas and structure), masterStudyNotes (structured markdown study sheet with headings and bullets for revision), and nextSteps (array of 4 concrete actions to practice or study next).
3. For EVERY day (1 through ${slices.length}), provide:
   - dayNumber (integer matching the slice)
   - title (clear, specific topic progression for that slice of the course, <= 120 chars)
   - summary (concise 1-2 sentence explanation of what the student learns that day, <= 400 chars)
   - tasks (3 concrete daily checklist task strings: e.g., watching the timestamp slice, practicing an exercise, and reviewing key takeaways)
   - keyConcepts (for Days 1..${deepLimit}: 3-5 concise key concept strings; for Days ${deepLimit + 1}+: at least 2 key concept strings)
   - studyNotes (for Days 1..${deepLimit}: well-structured, genuinely helpful study notes in plain markdown with bullet points, formulas or code examples, and common pitfalls, ~100-180 words; for Days ${deepLimit + 1}+: a crisp 2-sentence preview note so later days stay lightweight until opened)
   - quizQuestions (for Days 1..${deepLimit}: 3 multiple-choice questions with 4 options each, 0-based correctIndex, and a clear explanation; for Days ${deepLimit + 1}+: empty array [])`;

        const rawJson = await generateJsonWithFallback(ai, prompt, {
          type: Type.OBJECT,
          properties: {
            courseTitle: { type: Type.STRING },
            category: { type: Type.STRING },
            videoSummary: { type: Type.STRING },
            masterStudyNotes: { type: Type.STRING },
            nextSteps: { type: Type.ARRAY, items: { type: Type.STRING } },
            modules: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  dayNumber: { type: Type.INTEGER },
                  title: { type: Type.STRING },
                  summary: { type: Type.STRING },
                  tasks: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  keyConcepts: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  studyNotes: { type: Type.STRING },
                  quizQuestions: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        question: { type: Type.STRING },
                        options: {
                          type: Type.ARRAY,
                          items: { type: Type.STRING },
                        },
                        correctIndex: { type: Type.INTEGER },
                        explanation: { type: Type.STRING },
                      },
                      required: ['question', 'options', 'correctIndex', 'explanation'],
                    },
                  },
                },
                required: [
                  'dayNumber',
                  'title',
                  'summary',
                  'tasks',
                  'keyConcepts',
                  'studyNotes',
                  'quizQuestions',
                ],
              },
            },
          },
          required: ['courseTitle', 'category', 'videoSummary', 'masterStudyNotes', 'nextSteps', 'modules'],
        });

        const parsedRes = JSON.parse(rawJson) as {
          courseTitle?: string;
          category?: string;
          videoSummary?: string;
          masterStudyNotes?: string;
          nextSteps?: string[];
          modules?: GeneratedModuleItem[];
        };
        generatedCourseTitle = parsedRes.courseTitle || resolvedTitle;
        generatedCategory = parsedRes.category || 'Self-Paced Study';
        generatedVideoSummary = parsedRes.videoSummary || '';
        generatedMasterNotes = parsedRes.masterStudyNotes || '';
        generatedNextSteps = Array.isArray(parsedRes.nextSteps) ? parsedRes.nextSteps : [];
        genModules = Array.isArray(parsedRes.modules) ? parsedRes.modules : [];
      }

      const courseId = sanitizeId(`crs_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);

      const modules = slices.map((slice) => {
        const match = genModules.find((m) => m.dayNumber === slice.dayNumber);
        const phase =
          !match && genPhases.length > 0
            ? genPhases.find(
                (p) => slice.dayNumber >= p.startDay && slice.dayNumber <= p.endDay
              ) || genPhases[Math.min(genPhases.length - 1, Math.floor((slice.dayNumber - 1) / 25))]
            : undefined;
        const partNum = phase ? slice.dayNumber - phase.startDay + 1 : 1;

        const taskStrings =
          match?.tasks && match.tasks.length > 0
            ? match.tasks.slice(0, 6)
            : phase?.tasks && phase.tasks.length > 0
            ? phase.tasks.slice(0, 6)
            : [
                `Watch Day ${slice.dayNumber} video segment (${slice.durationMinutes} min)`,
                'Write down 3 core takeaways in your notes',
                'Complete the daily review check',
              ];

        const moduleId = sanitizeId(`day_${slice.dayNumber}`);
        const fallbackTitle = slice.chapterTitle
          ? `Day ${slice.dayNumber}: ${slice.chapterTitle}`
          : phase
          ? `${phase.title} · Part ${partNum}`
          : `Day ${slice.dayNumber}: Core Lesson`;
        const modTitle =
          sanitizeText(match?.title || fallbackTitle, 180) ||
          `Day ${slice.dayNumber}: Core Lesson`;
        const modSummary =
          sanitizeText(
            match?.summary ||
              phase?.summary ||
              `Focused ${slice.durationMinutes}-minute segment covering key concepts.`,
            800
          ) || `Focused ${slice.durationMinutes}-minute segment covering key concepts.`;

        const cleanTasks = taskStrings
          .map((label, idx) => ({
            id: `t_${slice.dayNumber}_${idx + 1}`,
            label: sanitizeText(label || `Study task ${idx + 1}`, 200) || `Study task ${idx + 1}`,
            done: false,
          }))
          .filter((t) => t.label.length > 0);

        const rawConcepts =
          match?.keyConcepts && match.keyConcepts.length > 0
            ? match.keyConcepts
            : phase?.keyConcepts || [];

        const rawNotes =
          match?.studyNotes ||
          (phase
            ? `${phase.summary}\n\nClick Generate Full Study Guide & Quiz when you start Day ${slice.dayNumber} for detailed notes and practice questions.`
            : '');

        return {
          id: moduleId,
          courseId,
          dayNumber: slice.dayNumber,
          title: modTitle,
          summary: modSummary,
          startSeconds: slice.startSeconds,
          endSeconds: slice.endSeconds,
          durationMinutes: slice.durationMinutes,
          completed: false,
          tasks: cleanTasks,
          keyConcepts: rawConcepts.slice(0, 8).map((c) => sanitizeText(c, 120)).filter(Boolean),
          studyNotes: sanitizeText(rawNotes, 4800),
          personalNotes: '',
          quizQuestions: (match?.quizQuestions || []).slice(0, 6).map((q, idx) => ({
            id: `q_${slice.dayNumber}_${idx + 1}`,
            question: sanitizeText(q.question || 'Review question', 300) || 'Review question',
            options: (q.options || []).slice(0, 4).map((o) => sanitizeText(o, 200) || 'Option'),
            correctIndex:
              typeof q.correctIndex === 'number' && q.correctIndex >= 0 && q.correctIndex < 4
                ? q.correctIndex
                : 0,
            explanation:
              sanitizeText(q.explanation || 'Review this concept in the study notes.', 400) ||
              'Review this concept in the study notes.',
          })),
          quizScore: -1,
          quizAttempts: 0,
        };
      });

      const totalTasks = modules.reduce((sum, m) => sum + m.tasks.length, 0);

      return res.json({
        course: {
          id: courseId,
          title: sanitizeText(generatedCourseTitle || resolvedTitle, 180) || resolvedTitle,
          channelName: resolvedChannel,
          youtubeUrl: parsed.normalizedUrl,
          youtubeVideoId: sanitizeText(parsed.videoId || parsed.playlistId || 'video', 32) || 'video',
          category: sanitizeText(generatedCategory || 'Self-Paced Study', 60) || 'Self-Paced Study',
          thumbnailUrl: resolvedThumb,
          totalDurationMinutes,
          dailyPaceMinutes,
          totalDays: modules.length,
          completedDays: 0,
          totalTasks,
          completedTasks: 0,
          quizAverage: 0,
          quizzesTaken: 0,
          status: 'active' as const,
          videoSummary: sanitizeText(generatedVideoSummary, 4800),
          masterStudyNotes: sanitizeText(generatedMasterNotes, 9500),
          nextSteps: generatedNextSteps
            .slice(0, 8)
            .map((s) => sanitizeText(s, 280))
            .filter(Boolean),
        },
        modules,
      });
    } catch (err) {
      return handleGeminiError(err, res);
    }
  });

  app.post('/api/courses/enrich-module', async (req, res) => {
    try {
      const body =
        req.body && typeof req.body === 'object' && !Array.isArray(req.body)
          ? (req.body as Record<string, unknown>)
          : {};
      const courseTitle = typeof body.courseTitle === 'string' ? body.courseTitle : '';
      const moduleTitle = typeof body.moduleTitle === 'string' ? body.moduleTitle : '';
      const summary = typeof body.summary === 'string' ? body.summary : '';

      if (!courseTitle.trim() || !moduleTitle.trim()) {
        return res.status(400).json({ error: 'Course title and module title are required.' });
      }

      const ai = getGeminiClient();
      const rawDay = Number(body.dayNumber);
      const rawDur = Number(body.durationMinutes);
      const dayNum = Math.max(1, Math.min(MAX_COURSE_DAYS, Math.round(Number.isFinite(rawDay) ? rawDay : 1)));
      const duration = Math.max(5, Math.min(360, Math.round(Number.isFinite(rawDur) ? rawDur : 45)));

      const prompt = `Generate comprehensive study notes and a 4-question practice quiz for a student taking this daily module:
Course: "${sanitizeText(courseTitle, 180)}"
Day ${dayNum}: "${sanitizeText(moduleTitle, 180)}"
Summary: "${sanitizeText(summary, 500)}"
Segment Duration: ${duration} minutes

Provide:
- keyConcepts: 4 concise key concepts
- studyNotes: Detailed, structured markdown notes with bullet points, concrete examples/code or formulas where relevant, and common pitfalls (~250 words)
- quizQuestions: 4 challenging multiple-choice questions (4 options each, 0-based correctIndex, clear explanation)`;

      const rawJson = await generateJsonWithFallback(ai, prompt, {
        type: Type.OBJECT,
        properties: {
          keyConcepts: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          studyNotes: { type: Type.STRING },
          quizQuestions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                question: { type: Type.STRING },
                options: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                correctIndex: { type: Type.INTEGER },
                explanation: { type: Type.STRING },
              },
              required: ['question', 'options', 'correctIndex', 'explanation'],
            },
          },
        },
        required: ['keyConcepts', 'studyNotes', 'quizQuestions'],
      });

      const parsed = JSON.parse(rawJson) as {
        keyConcepts?: string[];
        studyNotes?: string;
        quizQuestions?: Array<{
          question: string;
          options: string[];
          correctIndex: number;
          explanation: string;
        }>;
      };

      return res.json({
        keyConcepts: (parsed.keyConcepts || []).slice(0, 8).map((c) => sanitizeText(c, 120)),
        studyNotes: sanitizeText(parsed.studyNotes || '', 4800),
        quizQuestions: (parsed.quizQuestions || []).slice(0, 6).map((q, idx) => ({
          id: `q_${dayNum}_${idx + 1}`,
          question: sanitizeText(q.question, 300),
          options: (q.options || []).slice(0, 4).map((o) => sanitizeText(o, 200)),
          correctIndex:
            typeof q.correctIndex === 'number' && q.correctIndex >= 0 && q.correctIndex < 4
              ? q.correctIndex
              : 0,
          explanation: sanitizeText(q.explanation || '', 400),
        })),
      });
    } catch (err) {
      return handleGeminiError(err, res);
    }
  });

  app.post('/api/courses/video-summary', async (req, res) => {
    try {
      const body =
        req.body && typeof req.body === 'object' && !Array.isArray(req.body)
          ? (req.body as Record<string, unknown>)
          : {};
      const courseTitle = typeof body.courseTitle === 'string' ? body.courseTitle : '';
      const channelName = typeof body.channelName === 'string' ? body.channelName : 'Creator';
      const studentNotesRaw = typeof body.studentNotes === 'string' ? body.studentNotes : '';
      const rawTotalDuration = Number(body.totalDurationMinutes);
      const totalDurationMinutes = Math.max(
        10,
        Math.min(MAX_VIDEO_MINUTES, Math.round(Number.isFinite(rawTotalDuration) ? rawTotalDuration : 60))
      );

      if (!courseTitle.trim()) {
        return res.status(400).json({ error: 'Course title is required to generate a summary.' });
      }

      const ai = getGeminiClient();
      const outlineLines = Array.isArray(body.moduleOutline)
        ? body.moduleOutline
            .slice(0, 40)
            .filter(
              (m): m is { dayNumber?: unknown; title?: unknown; summary?: unknown } =>
                Boolean(m) && typeof m === 'object'
            )
            .map((m, idx) => {
              const dayNum =
                typeof m.dayNumber === 'number' && Number.isFinite(m.dayNumber)
                  ? Math.max(1, Math.min(MAX_COURSE_DAYS, Math.round(m.dayNumber)))
                  : idx + 1;
              const modTitle = typeof m.title === 'string' ? m.title : `Lesson ${dayNum}`;
              const modSummary = typeof m.summary === 'string' ? m.summary : '';
              return `Day ${dayNum}: ${sanitizeText(modTitle, 120)} — ${sanitizeText(modSummary, 220)}`;
            })
            .join('\n')
        : '';
      const studentNotes = sanitizeText(studentNotesRaw, 4000);

      const prompt = `Summarize this entire educational YouTube video course and synthesize master study notes plus actionable next steps for the student's further study and practice.

Course Title: "${sanitizeText(courseTitle, 180)}"
Creator: "${sanitizeText(channelName, 120)}"
Total Duration: ${totalDurationMinutes} minutes

Lesson Breakdown:
${outlineLines || 'Full multi-lesson video curriculum'}

${studentNotes ? `Student's Personal Notes & Timestamp Bookmarks to Fold In:\n${studentNotes}\n` : ''}
Return JSON with:
- videoSummary: 160–240 word cohesive summary covering the entire video from beginning to end.
- masterStudyNotes: structured markdown study guide (~260–360 words with ### headings, crisp bullet takeaways, key concepts/patterns, and common pitfalls) incorporating the student's notes if provided.
- nextSteps: 4–5 concrete actionable next steps for revision, projects, and further mastery.`;

      const rawJson = await generateJsonWithFallback(ai, prompt, {
        type: Type.OBJECT,
        properties: {
          videoSummary: { type: Type.STRING },
          masterStudyNotes: { type: Type.STRING },
          nextSteps: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['videoSummary', 'masterStudyNotes', 'nextSteps'],
      });

      const parsed = JSON.parse(rawJson) as {
        videoSummary?: string;
        masterStudyNotes?: string;
        nextSteps?: string[];
      };

      return res.json({
        videoSummary: sanitizeText(parsed.videoSummary || '', 4800),
        masterStudyNotes: sanitizeText(parsed.masterStudyNotes || '', 9500),
        nextSteps: (parsed.nextSteps || [])
          .slice(0, 8)
          .map((s) => sanitizeText(s, 280))
          .filter(Boolean),
      });
    } catch (err) {
      return handleGeminiError(err, res);
    }
  });

  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (err instanceof SyntaxError && 'body' in err) {
        return res.status(400).json({ error: 'Invalid JSON request payload.' });
      }
      if (err) {
        console.error('Unhandled request error:', err instanceof Error ? err.message : String(err));
        return res.status(500).json({ error: 'Unexpected server error.' });
      }
      return next();
    }
  );

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  interface RoomSocketMeta {
    ws: WebSocket;
    roomCode: string;
    memberId: string;
    memberToken: string;
  }

  const roomSocketGroups = new Map<string, Set<RoomSocketMeta>>();

  function broadcastRoomState(roomCode: string, payload: unknown) {
    const code = normalizeRoomCode(roomCode);
    const group = roomSocketGroups.get(code);
    if (!group || group.size === 0) return;
    const encoded = JSON.stringify(payload);
    for (const entry of group) {
      if (entry.ws.readyState === WebSocket.OPEN) {
        entry.ws.send(encoded);
      }
    }
  }

  function isSameOriginUpgrade(req: http.IncomingMessage): boolean {
    const secFetchSite = req.headers['sec-fetch-site'];
    if (typeof secFetchSite === 'string' && secFetchSite.toLowerCase() === 'cross-site') {
      return false;
    }
    const origin = req.headers.origin;
    if (!origin) return true;
    try {
      const originHost = new URL(origin).host.toLowerCase();
      const allowedHosts = new Set<string>();
      if (typeof req.headers.host === 'string') allowedHosts.add(req.headers.host.toLowerCase());
      if (typeof req.headers['x-forwarded-host'] === 'string') {
        for (const h of req.headers['x-forwarded-host'].split(',')) {
          const clean = h.trim().toLowerCase();
          if (clean) allowedHosts.add(clean);
        }
      }
      if (process.env.APP_URL) {
        try {
          allowedHosts.add(new URL(process.env.APP_URL).host.toLowerCase());
        } catch {
          // ignore invalid APP_URL
        }
      }
      return allowedHosts.has(originHost);
    } catch {
      return false;
    }
  }

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true, maxPayload: 32 * 1024 });
  const wsMessageLimiter = createSlidingRateLimiter(10_000, 40);

  httpServer.on('upgrade', (req, socket, head) => {
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      if (url.pathname !== '/ws/study-room') {
        socket.destroy();
        return;
      }
      if (!isSameOriginUpgrade(req)) {
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
        return;
      }

      const code = normalizeRoomCode(url.searchParams.get('code') || '');
      const memberId = url.searchParams.get('memberId') || '';
      const token = url.searchParams.get('token') || '';

      const authRes = roomStore.authenticateMember(code, memberId, token);

      wss.handleUpgrade(req, socket, head, (ws) => {
        const meta: RoomSocketMeta = {
          ws,
          roomCode: authRes.room.roomCode,
          memberId,
          memberToken: token,
        };
        let group = roomSocketGroups.get(meta.roomCode);
        if (!group) {
          group = new Set();
          roomSocketGroups.set(meta.roomCode, group);
        }
        group.add(meta);

        // Send initial full state and notify peers member is online
        ws.send(JSON.stringify({ type: 'room:state', room: authRes.room }));
        broadcastRoomState(meta.roomCode, { type: 'room:state', room: authRes.room });

        ws.on('message', (rawBuf) => {
          const rate = wsMessageLimiter(`${meta.roomCode}:${meta.memberId}`);
          if (!rate.allowed) {
            ws.send(JSON.stringify({ type: 'room:error', error: 'Slow down a moment before sending more updates.' }));
            return;
          }
          try {
            const msg = JSON.parse(rawBuf.toString('utf8')) as Record<string, unknown>;
            const kind = typeof msg.type === 'string' ? msg.type : '';

            if (kind === 'playback:update') {
              const updated = roomStore.updatePlayback({
                roomCode: meta.roomCode,
                memberId: meta.memberId,
                memberToken: meta.memberToken,
                dayNumber: Number(msg.dayNumber),
                videoSeconds: Number(msg.videoSeconds),
                isPlaying: Boolean(msg.isPlaying),
                playbackRate: typeof msg.playbackRate === 'number' ? msg.playbackRate : undefined,
                action:
                  typeof msg.action === 'string'
                    ? (msg.action as RoomPlaybackAction)
                    : undefined,
              });
              broadcastRoomState(meta.roomCode, { type: 'room:state', room: updated });
            } else if (kind === 'timer:update') {
              const updated = roomStore.updateTimer({
                roomCode: meta.roomCode,
                memberId: meta.memberId,
                memberToken: meta.memberToken,
                durationMinutes: Number(msg.durationMinutes),
                remainingSeconds: Number(msg.remainingSeconds),
                running: Boolean(msg.running),
              });
              broadcastRoomState(meta.roomCode, { type: 'room:state', room: updated });
            } else if (kind === 'progress:update') {
              const updated = roomStore.updateMemberProgress({
                roomCode: meta.roomCode,
                memberId: meta.memberId,
                memberToken: meta.memberToken,
                currentDay: Number(msg.currentDay),
                completedDays: Number(msg.completedDays),
                quizAverage: Number(msg.quizAverage),
              });
              broadcastRoomState(meta.roomCode, { type: 'room:state', room: updated });
            } else if (kind === 'chat:send') {
              const chat = roomStore.addChatMessage({
                roomCode: meta.roomCode,
                memberId: meta.memberId,
                memberToken: meta.memberToken,
                text: typeof msg.text === 'string' ? msg.text : '',
              });
              broadcastRoomState(meta.roomCode, { type: 'room:state', room: chat.room });
            } else if (kind === 'cheer:send') {
              const cheerKind: CheerKind =
                msg.cheerType === 'fire' || msg.cheerType === 'clap' || msg.cheerType === 'focus'
                  ? msg.cheerType
                  : 'clap';
              const resCheer = roomStore.sendCheer({
                roomCode: meta.roomCode,
                memberId: meta.memberId,
                memberToken: meta.memberToken,
                cheerType: cheerKind,
              });
              broadcastRoomState(meta.roomCode, {
                type: 'room:cheer',
                cheerType: cheerKind,
                fromName: resCheer.message.memberName,
                room: resCheer.room,
              });
            } else if (kind === 'reaction:send') {
              const reactionType: RoomReactionKind =
                msg.reactionType === 'fire' ||
                msg.reactionType === 'lightbulb' ||
                msg.reactionType === 'mindblown' ||
                msg.reactionType === 'clap'
                  ? msg.reactionType
                  : 'fire';
              const resReaction = roomStore.sendTimestampReaction({
                roomCode: meta.roomCode,
                memberId: meta.memberId,
                memberToken: meta.memberToken,
                reactionType,
                dayNumber: Number(msg.dayNumber),
                videoSeconds: Number(msg.videoSeconds),
              });
              broadcastRoomState(meta.roomCode, {
                type: 'room:reaction',
                reaction: resReaction.reaction,
                room: resReaction.room,
              });
            }
          } catch (err) {
            const errMsg = err instanceof Error ? err.message : 'Invalid study room update.';
            ws.send(JSON.stringify({ type: 'room:error', error: errMsg }));
          }
        });

        ws.on('close', () => {
          const grp = roomSocketGroups.get(meta.roomCode);
          if (grp) {
            grp.delete(meta);
            if (grp.size === 0) roomSocketGroups.delete(meta.roomCode);
          }
          const nextState = roomStore.markDisconnected(meta.roomCode, meta.memberId);
          if (nextState) {
            broadcastRoomState(meta.roomCode, { type: 'room:state', room: nextState });
          }
        });
      });
    } catch {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
    }
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`CoursePace server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
