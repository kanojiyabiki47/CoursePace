import type { Course, CourseModule, StudyLog } from '../types/course';
import { getLocalDateIso, shiftIsoDate } from '../utils/courseMath';
import fullstackCourseThumb from '../assets/images/course_fullstack_typescript_1796904419159.jpg';
import algorithmsCourseThumb from '../assets/images/course_algorithms_systems_1796904418862.jpg';

export const SAMPLE_THUMBNAIL_FALLBACKS: Record<string, string> = {
  '/src/assets/images/course_fullstack_typescript_1796904419159.jpg': fullstackCourseThumb,
  '/src/assets/images/course_algorithms_systems_1796904418862.jpg': algorithmsCourseThumb,
};

export interface SampleCourseBundle {
  course: Course;
  modules: CourseModule[];
}

function buildLongCourseModules(
  courseId: string,
  ownerId: string,
  topics: Array<{
    title: string;
    summary: string;
    concepts: string[];
    notes: string;
    tasks: string[];
    quiz: Array<{
      question: string;
      options: string[];
      correctIndex: number;
      explanation: string;
    }>;
  }>,
  sliceMinutes: number,
  completedDaysCount: number
): CourseModule[] {
  return topics.map((t, index) => {
    const dayNumber = index + 1;
    const startSeconds = index * sliceMinutes * 60;
    const endSeconds = (index + 1) * sliceMinutes * 60;
    const isCompleted = dayNumber <= completedDaysCount;
    return {
      id: `day_${dayNumber}`,
      courseId,
      ownerId,
      dayNumber,
      title: t.title,
      summary: t.summary,
      startSeconds,
      endSeconds,
      durationMinutes: sliceMinutes,
      completed: isCompleted,
      tasks: t.tasks.map((label, ti) => ({
        id: `t_${dayNumber}_${ti + 1}`,
        label,
        done: isCompleted || (dayNumber === completedDaysCount + 1 && ti === 0),
      })),
      keyConcepts: t.concepts,
      studyNotes: t.notes,
      personalNotes:
        dayNumber === 1
          ? '[00:12:40] Strict null checks & tsconfig strict flag setup\n[00:38:15] Discriminated union FetchState pattern example'
          : '',
      quizQuestions: t.quiz.map((q, qi) => ({
        id: `q_${dayNumber}_${qi + 1}`,
        ...q,
      })),
      quizScore: isCompleted ? 100 : -1,
      quizAttempts: isCompleted ? 1 : 0,
    };
  });
}

const FULLSTACK_TOPICS = [
  {
    title: 'TypeScript Type System & Strict Mode Foundations',
    summary: 'Set up strict TypeScript tooling, primitive annotations, union types, and type narrowing.',
    concepts: ['Type Inference', 'Discriminated Unions', 'Strict Null Checks', 'Type Narrowing'],
    notes: `### Core Takeaways\n- Enable \`"strict": true\` in \`tsconfig.json\` from day one so null/undefined bugs fail at compile time.\n- Prefer **discriminated unions** (a shared \`status\` or \`kind\` literal field) over optional property bags.\n\n\`\`\`ts\ntype FetchState<T> =\n  | { status: 'loading' }\n  | { status: 'ready'; data: T }\n  | { status: 'error'; message: string };\n\`\`\`\n\n### Watch Out For\n- Avoid \`any\` as an escape hatch; use \`unknown\` and narrow with \`typeof\` or type guards.`,
    tasks: [
      'Watch 00:00:00 – 01:10:00 and follow along with compiler flags',
      'Refactor 3 loosely typed helper functions using discriminated unions',
      'Review key takeaways and complete the Day 1 knowledge check',
    ],
    quiz: [
      {
        question: 'Which TypeScript type forces you to narrow before accessing properties?',
        options: ['any', 'unknown', 'object', 'never'],
        correctIndex: 1,
        explanation: 'unknown is the type-safe counterpart to any—you must narrow it before using its value.',
      },
      {
        question: 'What makes a union type a discriminated union?',
        options: [
          'Every member is a class',
          'A shared literal property like kind or status',
          'Using type assertions with as',
          'Exporting from an index file',
        ],
        correctIndex: 1,
        explanation: 'A common literal discriminant lets TypeScript narrow the branch automatically in switch/if checks.',
      },
      {
        question: 'Why avoid turning off strictNullChecks in a large project?',
        options: [
          'It slows down CSS compilation',
          'It hides runtime undefined property crashes until production',
          'It disables async/await syntax',
          'It prevents importing npm packages',
        ],
        correctIndex: 1,
        explanation: 'strictNullChecks catches missing null/undefined handling during compilation rather than at runtime.',
      },
    ],
  },
  {
    title: 'Generics, Utility Types & API Contracts',
    summary: 'Write reusable generic functions, constraints, Pick/Omit helpers, and typed API responses.',
    concepts: ['Generic Constraints', 'keyof & typeof', 'Partial / Pick / Omit', 'Mapped Types'],
    notes: `### Core Takeaways\n- Use \`<T extends { id: string }>\` when a generic function needs guaranteed shape.\n- Built-in utility types (\`Pick\`, \`Omit\`, \`Record\`) keep form DTOs synchronized with database entities without duplicating interfaces.\n\n### Practice Tip\n- Model API responses as generic envelopes \`ApiResponse<T>\` so every endpoint shares one error contract.`,
    tasks: [
      'Watch 01:10:00 – 02:20:00 on generics and mapped utility types',
      'Build a typed createRepository<T>() wrapper in a sandbox file',
      'Pass the Day 2 quiz with 70% or higher',
    ],
    quiz: [
      {
        question: 'Which utility type creates a new type with only selected keys from an interface?',
        options: ['Omit<T, K>', 'Pick<T, K>', 'Exclude<T, U>', 'ReturnType<T>'],
        correctIndex: 1,
        explanation: 'Pick<T, K> constructs a type by picking the specified property keys K from T.',
      },
      {
        question: 'What does extends do inside <T extends HasId>?',
        options: [
          'Creates a runtime subclass',
          'Constrains T so callers must pass an object matching HasId',
          'Makes all properties optional',
          'Converts T into a tuple',
        ],
        correctIndex: 1,
        explanation: 'In generic parameters, extends acts as a structural constraint on allowed type arguments.',
      },
    ],
  },
  {
    title: 'React Component Architecture & State Modeling',
    summary: 'Structure reusable components, lift state cleanly, and eliminate redundant derived state.',
    concepts: ['Derived State', 'Controlled Inputs', 'Component Composition', 'Children Props'],
    notes: `### Core Takeaways\n- Never store values in \`useState\` that can be calculated directly from existing props or state during render.\n- Pass components via \`children\` or render slots to avoid prop-drilling 4 levels deep.\n\n### Common Mistake\n- Syncing props into local state with \`useEffect\` often introduces stale UI bugs; compute or lift state instead.`,
    tasks: [
      'Watch 02:20:00 – 03:30:00 on React state & composition patterns',
      'Identify and remove 1 redundant useEffect state sync in your practice app',
      'Take the Day 3 check-in quiz',
    ],
    quiz: [
      {
        question: 'How should you handle totals or filtered lists derived from state?',
        options: [
          'Store them in a second useState and sync with useEffect',
          'Compute them directly during render (or useMemo if expensive)',
          'Write them to localStorage on every keystroke',
          'Use document.querySelector',
        ],
        correctIndex: 1,
        explanation: 'Computing derived values during render guarantees your UI never goes out of sync.',
      },
      {
        question: 'Which pattern prevents deep prop drilling for layout wrappers?',
        options: ['Global mutable variables', 'Component composition with children', 'Nested if-else chains', 'Inline scripts'],
        correctIndex: 1,
        explanation: 'Composing slots via children keeps wrapper components decoupled from inner business data.',
      },
    ],
  },
  {
    title: 'Async Data Fetching, AbortControllers & Caching',
    summary: 'Handle loading, error, and race-condition cancellation cleanly in modern React effects.',
    concepts: ['AbortController', 'Race Conditions', 'Optimistic UI', 'Error Boundaries'],
    notes: `### Core Takeaways\n- Always pass \`controller.signal\` into \`fetch\` inside \`useEffect\` and abort on cleanup so fast filter clicks do not overwrite newer responses.\n- Separate network status (\`idle\`, \`loading\`, \`error\`, \`ready\`) cleanly in UI states.`,
    tasks: [
      'Watch 03:30:00 – 04:40:00 on async effects and race condition prevention',
      'Add AbortController cleanup to a live search input exercise',
      'Complete Day 4 quiz',
    ],
    quiz: [
      {
        question: 'Why attach an AbortController in a search useEffect?',
        options: [
          'To encrypt the JSON payload',
          'To cancel stale in-flight requests when the user types again',
          'To disable browser caching permanently',
          'To increase server memory',
        ],
        correctIndex: 1,
        explanation: 'Aborting previous requests prevents older slow responses from overwriting newer search results.',
      },
    ],
  },
  {
    title: 'REST APIs with Express, Validation & Middleware',
    summary: 'Design clean Express route handlers, request validation schemas, and centralized error responses.',
    concepts: ['Express Router', 'Input Validation', 'Middleware Chain', 'HTTP Status Codes'],
    notes: `### Core Takeaways\n- Validate every \`req.body\` payload at the boundary before hitting business logic or database calls.\n- Return consistent JSON error shapes (\`{ error: string }\`) with accurate \`400\`, \`403\`, \`404\`, and \`500\` status codes.`,
    tasks: [
      'Watch 04:40:00 – 05:50:00 on Express API design',
      'Build a validated POST endpoint with clear 400 error messages',
      'Complete Day 5 quiz',
    ],
    quiz: [
      {
        question: 'Which HTTP status code best fits an invalid request body from the client?',
        options: ['200 OK', '400 Bad Request', '301 Moved Permanently', '502 Bad Gateway'],
        correctIndex: 1,
        explanation: '400 Bad Request signals that the client sent malformed or invalid input.',
      },
    ],
  },
  {
    title: 'Database Modeling, Indexing & Query Efficiency',
    summary: 'Design normalized document/table schemas, composite indexes, and bounded pagination queries.',
    concepts: ['Data Modeling', 'Subcollections', 'Query Limits', 'Pagination Cursors'],
    notes: `### Core Takeaways\n- Keep frequently updated parent documents small; move growing child items (logs, comments, modules) into subcollections.\n- Bound list queries with \`limit()\` and cursor pagination so read costs stay predictable.`,
    tasks: [
      'Watch 05:50:00 – 07:00:00 on schema design and pagination',
      'Sketch entity relationships for a multi-course student tracker',
      'Complete Day 6 quiz',
    ],
    quiz: [
      {
        question: 'Why avoid storing unbounded arrays inside a single frequently updated document?',
        options: [
          'Arrays cannot hold strings',
          'Documents have size limits and every write rewrites the entire document',
          'Databases cannot sort numbers',
          'Subcollections are slower for single writes',
        ],
        correctIndex: 1,
        explanation: 'Growing arrays risk hitting document size caps and inflate write bandwidth on every update.',
      },
    ],
  },
  {
    title: 'Authentication Flows, Sessions & Access Rules',
    summary: 'Implement verified user sign-in, ownership checks, and least-privilege access rules.',
    concepts: ['Least Privilege', 'Token Verification', 'Ownership Checks', 'RBAC'],
    notes: `### Core Takeaways\n- Never trust client-sent \`userId\` fields alone—verify identity from the server auth context or security rules (\`request.auth.uid\`).\n- Default-deny everything first, then explicitly allowlist verified owner operations.`,
    tasks: [
      'Watch 07:00:00 – 08:10:00 on authentication and access control',
      'Audit an example rule set for missing ownership checks',
      'Complete Day 7 quiz',
    ],
    quiz: [
      {
        question: 'What is the safest starting policy for database security rules?',
        options: [
          'Allow read/write for everyone and restrict later',
          'Deny all reads and writes by default, then grant explicit verified owner rules',
          'Only hide routes in the frontend navigation',
          'Store passwords in localStorage',
        ],
        correctIndex: 1,
        explanation: 'Default-deny guarantees no unguarded collection is accidentally exposed.',
      },
    ],
  },
  {
    title: 'Testing Pure Logic, Edge Cases & Deployment',
    summary: 'Separate pure business math from UI components, write fast unit tests, and ship production builds.',
    concepts: ['Unit Testing', 'Decoupled Logic', 'Environment Variables', 'Production Builds'],
    notes: `### Core Takeaways\n- Moving calculations and parsers out of React components lets you run hundreds of assertions in milliseconds using \`node:test\`.\n- Keep secrets strictly in server environment variables, never inside browser bundles.`,
    tasks: [
      'Watch 08:10:00 – 09:20:00 on automated testing and build pipelines',
      'Write 3 unit tests for a date or progress calculation module',
      'Complete Day 8 quiz',
    ],
    quiz: [
      {
        question: 'Why decouple calculations from UI components before writing tests?',
        options: [
          'Pure TypeScript functions run fast without needing a full DOM or browser',
          'CSS files cannot be imported in browsers',
          'TypeScript only runs inside HTML',
          'Unit tests cannot assert numbers',
        ],
        correctIndex: 0,
        explanation: 'Pure functions are deterministic and run directly in Node without DOM setup overhead.',
      },
    ],
  },
];

// Expand into a realistic 30-day (35-hour) syllabus by appending progressive project days
const EXTRA_PROJECT_DAYS = [
  'CSS Grid, Flexbox & Responsive Design Systems',
  'Accessibility (WCAG AA), Keyboard Navigation & ARIA',
  'Forms, Validation UX & Optimistic Updates',
  'File Uploads, Media Streaming & Caching Headers',
  'Rate Limiting, Security Headers & Input Sanitization',
  'Real-Time Updates, WebSockets & Event Streams',
  'Background Jobs & Scheduled Workflows',
  'Performance Profiling, Bundle Splitting & Lazy Loading',
  'Search Indexing & Filtering Architectures',
  'Internationalization (i18n) & Date/Timezones',
  'Payments & Webhook Verification Patterns',
  'Error Monitoring, Logging & Observability',
  'CI/CD Pipelines & Automated Preview Deploys',
  'Capstone Part 1: Project Planning & Schema Design',
  'Capstone Part 2: Core Backend API Implementation',
  'Capstone Part 3: Interactive Frontend Workspace',
  'Capstone Part 4: Authentication & Security Hardening',
  'Capstone Part 5: End-to-End Testing & Polish',
  'Capstone Part 6: Production Launch & Post-Launch Audit',
  'Portfolio Walkthrough & Technical Interview Prep',
  'System Design Extensions & Scaling Strategies',
  'Course Graduation Review & Next Learning Path',
];

const FULL_30_TOPICS = [
  ...FULLSTACK_TOPICS,
  ...EXTRA_PROJECT_DAYS.map((title, idx) => ({
    title,
    summary: `Deep-dive module ${idx + 9} covering ${title.toLowerCase()} with practical implementation milestones.`,
    concepts: ['Architecture', 'Best Practices', 'Hands-On Lab'],
    notes: `### Module Focus: ${title}\n- Break this 70-minute block into a 40-minute focused watch session followed by 30 minutes of hands-on implementation.\n- Pause whenever the instructor introduces a new pattern and verify it in your own workspace.\n- Use the **Personal Notes** box below to capture commands, edge cases, or questions to revisit.`,
    tasks: [
      `Watch Day ${idx + 9} segment on ${title}`,
      'Implement the key pattern in your local practice project',
      'Summarize 2 takeaways in Personal Notes',
    ],
    quiz: [
      {
        question: `What is the recommended way to retain concepts from "${title}"?`,
        options: [
          'Watch at 2x speed without taking notes',
          'Pause to implement the pattern yourself and summarize key takeaways',
          'Skip directly to the final minute',
          'Memorize variable names without running code',
        ],
        correctIndex: 1,
        explanation: 'Active recall and hands-on coding immediately after watching solidify long-term retention.',
      },
      {
        question: 'When should you mark a daily module as complete?',
        options: [
          'Before starting the video',
          'After completing the watched slice, practice task, and review check',
          'Only after finishing all 35 hours',
          'Never',
        ],
        correctIndex: 1,
        explanation: 'Tracking each completed slice daily keeps momentum steady and makes a 35-hour course manageable.',
      },
    ],
  })),
];

const ALGO_TOPICS = [
  {
    title: 'Big-O Time & Space Complexity Intuition',
    summary: 'Analyze loops, recursion trees, and amortized runtime without memorizing formulas.',
    concepts: ['O(1) vs O(log n)', 'O(n log n)', 'Space Complexity', 'Amortized Analysis'],
    notes: `### Core Takeaways\n- Focus on how operations scale as input size \`n\` doubles.\n- Nested loops over the same array yield \`O(n^2)\`, while halving the search space yields \`O(log n)\`.`,
    tasks: [
      'Watch 00:00:00 – 01:00:00 on complexity fundamentals',
      'Classify 5 code snippets by worst-case time & space complexity',
      'Complete Day 1 quiz',
    ],
    quiz: [
      {
        question: 'What is the time complexity of binary search on a sorted array of n items?',
        options: ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)'],
        correctIndex: 1,
        explanation: 'Binary search halves the remaining search interval on every comparison.',
      },
    ],
  },
  {
    title: 'Arrays, Two Pointers & Sliding Window',
    summary: 'Solve subarray and pair-finding problems in linear O(n) time using pointer patterns.',
    concepts: ['Two Pointers', 'Sliding Window', 'Prefix Sums', 'In-Place Swaps'],
    notes: `### Core Takeaways\n- Use a **fixed or variable sliding window** whenever a problem asks for the longest/shortest contiguous subarray satisfying a condition.\n- Prefix sums turn repeated range-sum queries into \`O(1)\` lookups.`,
    tasks: [
      'Watch 01:00:00 – 02:00:00 on pointer techniques',
      'Trace a sliding window dry-run on paper for Longest Substring',
      'Complete Day 2 quiz',
    ],
    quiz: [
      {
        question: 'Which pattern optimizes contiguous subarray sum problems from O(n^2) to O(n)?',
        options: ['Bubble Sort', 'Sliding Window / Prefix Sums', 'Depth-First Search', 'Matrix Multiplication'],
        correctIndex: 1,
        explanation: 'Maintaining a running window state avoids recalculating overlapping subarrays.',
      },
    ],
  },
  {
    title: 'Hash Maps, Sets & Frequency Counters',
    summary: 'Trade O(n) memory for O(1) average lookup speed to solve grouping and lookup tasks.',
    concepts: ['Hash Collisions', 'Frequency Maps', 'Two-Sum Pattern', 'Caching'],
    notes: `### Core Takeaways\n- Whenever an inner loop searches for a complement or duplicate, replace it with a \`Map\` or \`Set\` lookup.`,
    tasks: [
      'Watch 02:00:00 – 03:00:00 on hash tables',
      'Implement an anagram grouper using a Map',
      'Complete Day 3 quiz',
    ],
    quiz: [
      {
        question: 'What is the average-case lookup time of a hash map?',
        options: ['O(1)', 'O(log n)', 'O(n)', 'O(n^2)'],
        correctIndex: 0,
        explanation: 'A good hash function distributes keys evenly for constant-time average access.',
      },
    ],
  },
  {
    title: 'Stacks, Queues & Monotonic Patterns',
    summary: 'Model undo histories, bracket matching, and next-greater-element problems cleanly.',
    concepts: ['LIFO vs FIFO', 'Monotonic Stack', 'BFS Queue', 'Deque'],
    notes: `### Core Takeaways\n- Stacks shine for nested structures (parentheses, call stacks, DFS).\n- Monotonic stacks solve "next warmer day / next greater element" in \`O(n)\`.`,
    tasks: [
      'Watch 03:00:00 – 04:00:00 on stacks & queues',
      'Solve balanced parentheses validation from scratch',
      'Complete Day 4 quiz',
    ],
    quiz: [
      {
        question: 'Which data structure processes items in First-In, First-Out (FIFO) order?',
        options: ['Stack', 'Queue', 'Binary Heap', 'Trie'],
        correctIndex: 1,
        explanation: 'Queues dequeue elements in the exact order they arrived.',
      },
    ],
  },
  {
    title: 'Trees, BFS/DFS Traversals & Recursion',
    summary: 'Master pre-order, in-order, post-order, and level-order tree traversals.',
    concepts: ['DFS Recursion', 'Level-Order BFS', 'Binary Search Trees', 'Base Cases'],
    notes: `### Core Takeaways\n- Every recursive tree function starts with a clear null base case (\`if (!node) return ...\`).\n- Level-order traversal uses a Queue to visit nodes depth by depth.`,
    tasks: [
      'Watch 04:00:00 – 05:00:00 on trees and traversals',
      'Trace recursive maxDepth(root) step-by-step',
      'Complete Day 5 quiz',
    ],
    quiz: [
      {
        question: 'Which traversal visits a Binary Search Tree in sorted ascending order?',
        options: ['Pre-order', 'In-order', 'Post-order', 'Random-order'],
        correctIndex: 1,
        explanation: 'In-order visits Left -> Root -> Right, yielding sorted values in a BST.',
      },
    ],
  },
  {
    title: 'Graphs, Shortest Paths & Topological Sort',
    summary: 'Represent adjacency lists, detect cycles, and find shortest paths with BFS and Dijkstra.',
    concepts: ['Adjacency List', 'Visited Set', 'Topological Sort', 'Dijkstra'],
    notes: `### Core Takeaways\n- Always maintain a \`visited\` set when traversing graphs so cycles do not cause infinite loops.\n- Unweighted shortest path = BFS; weighted non-negative shortest path = Dijkstra.`,
    tasks: [
      'Watch 05:00:00 – 06:00:00 on graph algorithms',
      'Build an adjacency list for course prerequisites',
      'Complete Day 6 quiz',
    ],
    quiz: [
      {
        question: 'Why is a visited set critical in graph traversal?',
        options: [
          'To sort edge weights',
          'To avoid revisiting nodes in cycles infinitely',
          'To double recursion depth',
          'To convert graphs into strings',
        ],
        correctIndex: 1,
        explanation: 'Graphs can contain cycles; tracking visited nodes guarantees termination.',
      },
    ],
  },
];

export function getSampleCourses(ownerId = 'guest'): SampleCourseBundle[] {
  const fullstackModules = buildLongCourseModules(
    'sample_fullstack_35h',
    ownerId,
    FULL_30_TOPICS,
    70,
    2
  );
  const algoModules = buildLongCourseModules(
    'sample_algorithms_6h',
    ownerId,
    ALGO_TOPICS,
    60,
    1
  );

  const calcStats = (mods: CourseModule[]) => {
    const completedDays = mods.filter((m) => m.completed).length;
    const totalTasks = mods.reduce((s, m) => s + m.tasks.length, 0);
    const completedTasks = mods.reduce((s, m) => s + m.tasks.filter((t) => t.done).length, 0);
    const scored = mods.filter((m) => m.quizScore >= 0);
    const quizAverage =
      scored.length > 0
        ? Math.round(scored.reduce((s, m) => s + m.quizScore, 0) / scored.length)
        : 0;
    return {
      completedDays,
      totalTasks,
      completedTasks,
      quizAverage,
      quizzesTaken: scored.length,
    };
  };

  const s1 = calcStats(fullstackModules);
  const s2 = calcStats(algoModules);

  return [
    {
      course: {
        id: 'sample_fullstack_35h',
        ownerId,
        title: 'Full-Stack TypeScript, React & Backend Architecture (35-Hour Masterclass)',
        channelName: 'OpenEngineering Academy',
        youtubeUrl: 'https://www.youtube.com/watch?v=PkZNo7MFNFg',
        youtubeVideoId: 'PkZNo7MFNFg',
        category: 'Web Engineering',
        thumbnailUrl: fullstackCourseThumb,
        totalDurationMinutes: 2100,
        dailyPaceMinutes: 70,
        totalDays: fullstackModules.length,
        ...s1,
        status: 'active',
        videoSummary:
          'This 35-hour masterclass walks end-to-end from strict TypeScript language foundations into production React state architecture, REST/API contracts, authentication boundaries, database indexing, and CI/CD deployment. You learn how strong static contracts eliminate runtime drift between frontend UI components and backend persistence.',
        masterStudyNotes: `### Architecture Pillars\n- **End-to-End Type Safety:** Model API envelopes and discriminated states (\`loading | ready | error\`) once so impossible UI states cannot compile.\n- **Data Fetching & Cancellation:** Tie async requests to \`AbortController\` and stale-request guards to prevent race conditions during rapid navigation.\n- **Security & Auth Boundaries:** Enforce server-side authorization checks, strict CORS/origin validation, and schema sanitization on every mutation.\n\n### Revision Checklist\n- Review \`Pick\`, \`Omit\`, and generic repository constraints before coding your API layer.\n- Benchmark slow list queries with composite indexes before adding caching layers.`,
        nextSteps: [
          'Build a capstone full-stack tracker with strict TypeScript DTOs and end-to-end encrypted notes.',
          'Practice refactoring 3 existing REST endpoints into schema-validated handlers.',
          'Schedule a Day 7 and Day 21 flashcard review session to lock in async patterns.',
          'Explore load testing and observability logging before deploying to production.',
        ],
      },
      modules: fullstackModules,
    },
    {
      course: {
        id: 'sample_algorithms_6h',
        ownerId,
        title: 'Data Structures & Problem-Solving Patterns',
        channelName: 'Systems & CS Lab',
        youtubeUrl: 'https://www.youtube.com/watch?v=8hly31xKli0',
        youtubeVideoId: '8hly31xKli0',
        category: 'Computer Science',
        thumbnailUrl: algorithmsCourseThumb,
        totalDurationMinutes: 360,
        dailyPaceMinutes: 60,
        totalDays: algoModules.length,
        ...s2,
        status: 'active',
        videoSummary:
          'A focused 6-hour systematic breakdown of recurring algorithmic patterns: Big-O complexity tradeoffs, sliding windows, two pointers, trees/graphs with BFS/DFS, heap priority queues, and dynamic programming state transitions.',
        masterStudyNotes: `### Pattern Recognition Cheat Sheet\n- **Contiguous Subarray / String:** Use Sliding Window or Prefix Sum to drop O(n²) brute force down to O(n).\n- **Sorted Array Pairs:** Two Pointers converging from both ends or Binary Search on the answer space.\n- **Shortest Unweighted Path:** Breadth-First Search (BFS) with a visited set queued on discovery.\n- **Top-K / Streaming Median:** Min-Heap or dual heaps for O(n log k) bounds.\n\n### Interview Execution Habit\n- State constraints and brute-force time/space first, then identify the invariant that removes redundant work.`,
        nextSteps: [
          'Solve 2 timed problems per pattern (Sliding Window, BFS, Heap, 1D DP) without hints.',
          'Re-derive time and space complexity aloud for every completed module.',
          'Review flashcards every 3 days until pattern selection feels automatic.',
        ],
      },
      modules: algoModules,
    },
  ];
}

export function getSampleStudyLogs(ownerId = 'guest'): StudyLog[] {
  const today = getLocalDateIso();
  return [
    {
      id: 'log_sample_1',
      ownerId,
      date: shiftIsoDate(today, -3),
      courseId: 'sample_fullstack_35h',
      courseTitle: 'Full-Stack TypeScript, React & Backend Architecture',
      minutesStudied: 70,
      tasksCompleted: 3,
    },
    {
      id: 'log_sample_2',
      ownerId,
      date: shiftIsoDate(today, -2),
      courseId: 'sample_fullstack_35h',
      courseTitle: 'Full-Stack TypeScript, React & Backend Architecture',
      minutesStudied: 75,
      tasksCompleted: 3,
    },
    {
      id: 'log_sample_3',
      ownerId,
      date: shiftIsoDate(today, -1),
      courseId: 'sample_algorithms_6h',
      courseTitle: 'Data Structures & Problem-Solving Patterns',
      minutesStudied: 60,
      tasksCompleted: 3,
    },
    {
      id: 'log_sample_4',
      ownerId,
      date: today,
      courseId: 'sample_fullstack_35h',
      courseTitle: 'Full-Stack TypeScript, React & Backend Architecture',
      minutesStudied: 35,
      tasksCompleted: 1,
    },
  ];
}
