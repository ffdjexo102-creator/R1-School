import { q, sk, st, impossible, type R1SeedDomain } from './types.ts';

const cscSkills = [
  sk('csc-programming', 'Programming Fundamentals', 'Variables, control flow, functions and debugging.', 1, 1),
  sk('csc-data-structures', 'Data Structures', 'Arrays, lists, stacks, queues, trees and hashing.', 1, 2),
  sk('csc-algorithms', 'Algorithms', 'Sorting, searching, recursion and complexity analysis.', 2, 1),
  sk('csc-complexity', 'Complexity Analysis', 'Big-O reasoning about time and space.', 2, 2),
  sk('csc-computer-architecture', 'Computer Architecture', 'CPU, memory, binary and instruction execution.', 3, 1),
  sk('csc-operating-systems', 'Operating Systems', 'Processes, memory management and concurrency.', 3, 2),
  sk('csc-networks', 'Computer Networks', 'Protocols, the internet stack and communication.', 4, 1),
  sk('csc-theory-computation', 'Theory of Computation', 'Automata, languages and computability.', 4, 2),
];

const cscQuestions = [
  // ���� Programming Fundamentals ����������������������������������������������������������������������������������������������
  q('csc-programming', 1, 'Which structure repeats a block of code while a condition holds?', ['Loop', 'Class', 'Interface', 'Method'], 0, 'Loops repeat code under a condition.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('csc-programming', 2, 'A function returns 5 when called with 3. The variable that holds 3 is called a:', ['Parameter', 'Return type', 'Class', 'Package'], 0, 'Inputs to functions are parameters.', { knowledge: 1, memory: 0.8 }, 30),
  q('csc-programming', 3, 'A variable declared inside a function is visible:', ['Only inside that function', 'Everywhere in the program', 'Only in the main file', 'In all functions'], 0, 'Local scope limits visibility to the enclosing function.', { knowledge: 1, reasoning: 1 }, 35),
  q('csc-programming', 4, 'A program prints 1, 2, 3, then stops. Which construct most likely produced this?', ['A loop with a terminating condition', 'An infinite loop', 'A syntax error', 'A class definition'], 0, 'A bounded loop produces a finite sequence.', { reasoning: 1, knowledge: 1 }, 40),
  q('csc-programming', 5, 'A variable x = 10. Code runs x = x + 5 twice. What is x now?', ['20', '15', '25', '10'], 0, '10 + 5 + 5 = 20.', { reasoning: 1, accuracy: 1 }, 35),
  // ���� Data Structures ����������������������������������������������������������������������������������������������������������������
  q('csc-data-structures', 1, 'Which structure follows First-In-First-Out order?', ['Queue', 'Stack', 'Tree', 'Graph'], 0, 'Queues are FIFO.', { knowledge: 1, memory: 0.8 }, 30),
  q('csc-data-structures', 2, 'Which structure follows Last-In-First-Out order?', ['Stack', 'Queue', 'Array', 'Hash table'], 0, 'Stacks are LIFO.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('csc-data-structures', 3, 'A hash table provides average O(1) lookup by:', ['Hashing keys to slots', 'Scanning all elements', 'Sorting first', 'Recursion'], 0, 'Hashing maps keys directly to buckets.', { knowledge: 1, reasoning: 1 }, 35),
  q('csc-data-structures', 4, 'Which structure best represents a filesystem hierarchy?', ['Tree', 'Stack', 'Queue', 'Linked list'], 0, 'Trees model hierarchical organisation.', { knowledge: 1, reasoning: 1 }, 30),
  q('csc-data-structures', 5, 'A web browser back-button needs the last visited page first. The best structure is:', ['A stack', 'A queue', 'A hash set', 'A binary tree'], 0, 'LIFO order matches back-navigation.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 40),
  // ���� Algorithms ��������������������������������������������������������������������������������������������������������������������������
  q('csc-algorithms', 1, 'Which search requires the data to be sorted?', ['Binary search', 'Linear search', 'Breadth-first search', 'Random search'], 0, 'Binary search needs sorted input.', { knowledge: 1, memory: 0.8 }, 30),
  q('csc-algorithms', 2, 'Binary search halves the search space each step. For 1,024 elements, worst-case steps are:', ['10', '1,024', '512', '64'], 0, 'log2(1024) = 10 comparisons.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 40),
  q('csc-algorithms', 3, 'Which algorithm sorts by repeatedly finding the smallest remaining element?', ['Selection sort', 'Merge sort', 'Quick sort', 'Counting sort'], 0, 'Selection sort repeatedly selects the minimum.', { knowledge: 1, memory: 0.8 }, 30),
  q('csc-algorithms', 4, 'A recursive function needs a base case to:', ['Stop recursing', 'Start recursing', 'Sort data', 'Allocate memory'], 0, 'Base cases terminate recursion.', { knowledge: 1, reasoning: 1 }, 30),
  q('csc-algorithms', 5, 'Merge sort\'s guaranteed complexity is O(n log n). A list of 8 elements takes about how many comparisons in the worst case?', ['24', '8', '64', '16'], 0, 'n log2 n = 8 � 3 = 24.', { reasoning: 1, knowledge: 1, accuracy: 1 }, 45),
  // ���� Complexity Analysis ��������������������������������������������������������������������������������������������������������
  q('csc-complexity', 1, 'A single loop over n elements runs in:', ['O(n)', 'O(n²)', 'O(log n)', 'O(1)'], 0, 'One pass over n items is linear.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('csc-complexity', 2, 'Nested loops each over n elements run in:', ['O(n²)', 'O(n)', 'O(2n)', 'O(log n)'], 0, 'Two nested passes yield quadratic growth.', { knowledge: 1, reasoning: 1 }, 35),
  q('csc-complexity', 3, 'Accessing an array element by index runs in:', ['O(1)', 'O(n)', 'O(n²)', 'O(log n)'], 0, 'Random access is constant time.', { knowledge: 1, memory: 0.8 }, 30),
  q('csc-complexity', 4, 'An algorithm is O(n²). Doubling n multiplies its runtime by approximately:', ['4', '2', '8', '1'], 0, '(2n)² = 4n² � four times.', { reasoning: 1, accuracy: 1 }, 35),
  q('csc-complexity', 5, 'For n = 1,000, an O(n²) algorithm needs 1 ms. An O(n log n) algorithm on the same data is most likely:', ['Faster', 'Slower', 'Identical', 'Unpredictable'], 0, 'n log n grows far slower than n² for large n.', { reasoning: 1, knowledge: 1 }, 45),
  // ���� Computer Architecture ����������������������������������������������������������������������������������������������������
  q('csc-computer-architecture', 1, 'Binary uses which two digits?', ['0 and 1', '1 and 2', 'A and B', '0 and 9'], 0, 'Binary is base 2: 0 and 1.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('csc-computer-architecture', 2, 'Which component executes instructions?', ['CPU', 'Monitor', 'Keyboard', 'Printer'], 0, 'The CPU fetches and executes instructions.', { knowledge: 1, memory: 0.8 }, 30),
  q('csc-computer-architecture', 3, 'The binary number 1011 equals which decimal value?', ['11', '12', '9', '14'], 0, '8 + 0 + 2 + 1 = 11.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 40),
  q('csc-computer-architecture', 4, 'RAM is best described as:', ['Volatile fast storage', 'Permanent slow storage', 'A display buffer', 'A network card'], 0, 'RAM loses contents without power and is fast.', { knowledge: 1, reasoning: 0.8 }, 35),
  q('csc-computer-architecture', 5, 'A CPU with a 32-bit register can directly address at most:', ['4 GB of memory', '64 GB', '1 TB', '256 MB'], 0, '2³² bytes = 4 GB of address space.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 45),
  // ���� Operating Systems ������������������������������������������������������������������������������������������������������������
  q('csc-operating-systems', 1, 'Which OS component manages running programs?', ['Scheduler', 'Compiler', 'Assembler', 'Driver'], 0, 'The scheduler allocates CPU to processes.', { knowledge: 1, memory: 0.8 }, 30),
  q('csc-operating-systems', 2, 'A thread differs from a process because threads:', ['Share memory within a process', 'Have separate memory always', 'Run on the GPU', 'Never block'], 0, 'Threads share the parent process\'s address space.', { knowledge: 1, reasoning: 1 }, 40),
  q('csc-operating-systems', 3, 'Deadlock occurs when processes:', ['Wait for resources held by each other', 'Finish too quickly', 'Use too little CPU', 'Restart constantly'], 0, 'Circular waiting on held resources causes deadlock.', { knowledge: 1, reasoning: 1 }, 40),
  q('csc-operating-systems', 4, 'Virtual memory lets programs:', ['Use more memory than physical RAM', 'Run without a CPU', 'Skip the OS', 'Avoid disk entirely'], 0, 'Virtual memory swaps pages to disk, extending apparent RAM.', { knowledge: 1, reasoning: 0.8 }, 35),
  q('csc-operating-systems', 5, 'Two threads increment a shared counter with no lock. The final value is:', ['Unpredictable due to a race condition', 'Always correct', 'Always zero', 'Never changed'], 0, 'Unprotected concurrent updates race.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Computer Networks ������������������������������������������������������������������������������������������������������������
  q('csc-networks', 1, 'Which protocol delivers web pages over HTTP/HTTPS?', ['TCP/IP', 'SMTP', 'FTP', 'NTP'], 0, 'HTTP runs on top of TCP/IP.', { knowledge: 1, memory: 0.8 }, 30),
  q('csc-networks', 2, 'An IP address identifies:', ['A device on a network', 'A user\'s password', 'A file type', 'A screen resolution'], 0, 'IP addresses locate network interfaces.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('csc-networks', 3, 'TCP guarantees delivery; UDP trades that for:', ['Lower latency', 'Higher reliability', 'Better encryption', 'Longer packets'], 0, 'UDP skips handshakes and retransmission for speed.', { knowledge: 1, reasoning: 1 }, 40),
  q('csc-networks', 4, 'DNS translates:', ['Domain names to IP addresses', 'Files to folders', 'Emails to text', 'Passwords to hashes'], 0, 'DNS resolves names to addresses.', { knowledge: 1, memory: 0.8 }, 30),
  q('csc-networks', 5, 'HTTPS protects data in transit mainly via:', ['TLS encryption', 'Faster routing', 'Shorter URLs', 'More cookies'], 0, 'TLS encrypts the connection.', { knowledge: 1, reasoning: 0.8 }, 35),
  // ���� Theory of Computation ����������������������������������������������������������������������������������������������������
  q('csc-theory-computation', 1, 'A finite automaton has:', ['A finite number of states', 'Infinite states', 'No states', 'Only transitions'], 0, 'Finite automata use finitely many states.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('csc-theory-computation', 2, 'The Halting Problem asks whether a program:', ['Will terminate on a given input', 'Is fast enough', 'Is bug-free', 'Is encrypted'], 0, 'Halting asks about termination on input.', { knowledge: 1, memory: 0.8 }, 35),
  q('csc-theory-computation', 3, 'The Halting Problem is:', ['Undecidable', 'Trivially decidable', 'Solved by GPT', 'NP-complete only'], 0, 'No algorithm decides halting for all programs.', { knowledge: 1, reasoning: 1, memory: 0.6 }, 40),
  q('csc-theory-computation', 4, 'A regular expression can describe:', ['Patterns with finite memory', 'Any algorithm', 'All recursive functions', 'Only numbers'], 0, 'Regex corresponds to regular languages (finite memory).', { knowledge: 1, reasoning: 1 }, 40),
  impossible('csc-theory-computation', 'Prove or disprove: every undecidable language is reducible to the Halting Problem. Give the reduction argument in full, state precisely what it does and does not show about the structure of undecidable sets, and identify where Rice\'s theorem applies to your argument.', 'A complete answer proves that every undecidable language A is many-one reducible to the Halting problem K (standard construction or dovetailing argument), is precise about m-reducibility versus Turing reducibility, and correctly scopes Rice\'s theorem (properties of indices of computable functions, not arbitrary undecidable sets).', 'proof-construction-and-theorem-scoping', { reasoning: 1, transfer: 1, independence: 1, curiosity: 0.7 }, 600),
];

export const computerScience: R1SeedDomain = {
  slug: 'computer-science',
  stages: [
    st(1, 'Programming & Data', 'Code fundamentals and core data structures.'),
    st(2, 'Algorithms & Efficiency', 'Algorithm design and complexity.'),
    st(3, 'Systems', 'Architecture, OS and concurrency.'),
    st(4, 'Networks & Theory', 'Networking and computation theory.'),
  ],
  skills: cscSkills,
  questions: cscQuestions,
};

// ����������������������������������������������������������������������������������������������������������������������������������������������������������

const sftSkills = [
  sk('sft-requirements', 'Requirements Engineering', 'Gathering, specifying and validating requirements.', 1, 1),
  sk('sft-design', 'Software Design', 'Architecture, modularity and design principles.', 1, 2),
  sk('sft-version-control', 'Version Control & Collaboration', 'Git workflows and team coordination.', 2, 1),
  sk('sft-testing', 'Software Testing', 'Unit, integration and automated test strategies.', 2, 2),
  sk('sft-refactoring', 'Refactoring & Code Quality', 'Maintaining clean, readable, maintainable code.', 3, 1),
  sk('sft-agile', 'Agile Methodologies', 'Sprints, retrospectives and iterative delivery.', 3, 2),
  sk('sft-deployment', 'Deployment & DevOps', 'CI/CD, environments and release management.', 4, 1),
  sk('sft-software-maintenance', 'Maintenance & Reliability', 'Bugs, legacy systems and production support.', 4, 2),
];

const sftQuestions = [
  // ���� Requirements Engineering ����������������������������������������������������������������������������������������������
  q('sft-requirements', 1, '"The app must load in under 2 seconds" is a:', ['Non-functional requirement', 'Functional requirement', 'Design pattern', 'Bug report'], 0, 'Performance constraints are non-functional requirements.', { knowledge: 1, reasoning: 1 }, 35),
  q('sft-requirements', 2, 'A user story describes:', ['A feature from the user\'s perspective', 'A database schema', 'A test plan', 'A server log'], 0, 'User stories capture value from the user viewpoint.', { knowledge: 1, memory: 0.8 }, 30),
  q('sft-requirements', 3, 'Ambiguous requirements most often cause:', ['Rework and mismatched expectations', 'Faster delivery', 'Fewer bugs', 'Better design'], 0, 'Vagueness leads to rework.', { reasoning: 1, knowledge: 1 }, 40),
  q('sft-requirements', 4, 'The "3 amigos" approach aligns:', ['Product, development and testing views', 'Three databases', 'Three servers', 'Three languages'], 0, 'Product owner, developer and tester align on scope.', { knowledge: 1, reasoning: 1 }, 40),
  q('sft-requirements', 5, 'A stakeholder asks for "a faster checkout". The most effective response is:', ['Ask for measurable acceptance criteria', 'Implement without questions', 'Refuse the request', 'Ship the current version'], 0, 'Measurable criteria convert vague asks into testable scope.', { reasoning: 1, knowledge: 1, adaptability: 0.8 }, 50),
  // ���� Software Design ����������������������������������������������������������������������������������������������������������������
  q('sft-design', 1, 'Which principle states a class should have one reason to change?', ['Single Responsibility', 'YAGNI', 'DRY', 'KISS'], 0, 'SRP: one responsibility per class.', { knowledge: 1, memory: 0.8 }, 30),
  q('sft-design', 2, 'Separating an interface from its implementation is called:', ['Abstraction', 'Refactoring', 'Compilation', 'Optimisation'], 0, 'Abstraction hides implementation behind interfaces.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('sft-design', 3, 'A module with high cohesion has:', ['One clear purpose', 'Many unrelated jobs', 'No dependencies', 'Zero functions'], 0, 'Cohesion groups related responsibilities.', { knowledge: 1, reasoning: 1 }, 35),
  q('sft-design', 4, 'Loose coupling between services mainly enables:', ['Independent evolution', 'Faster CPU', 'Fewer tests', 'Smaller files'], 0, 'Loosely coupled parts can change independently.', { reasoning: 1, knowledge: 1 }, 40),
  q('sft-design', 5, 'A developer copies identical validation logic into 12 files. Which principle is violated?', ['DRY (Don\'t Repeat Yourself)', 'YAGNI', 'SOLID only', 'Fail-fast'], 0, 'Repeated logic violates DRY.', { reasoning: 1, knowledge: 1, memory: 0.6 }, 45),
  // ���� Version Control & Collaboration ��������������������������������������������������������������������������������
  q('sft-version-control', 1, 'Which command records a snapshot of changes?', ['git commit', 'git checkout', 'git clone', 'git status'], 0, 'Commits record snapshots.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('sft-version-control', 2, 'A merge conflict happens when:', ['Two branches edit the same lines', 'A commit is empty', 'Git is offline', 'The repo is new'], 0, 'Conflicting edits to the same lines cause conflicts.', { knowledge: 1, reasoning: 1 }, 35),
  q('sft-version-control', 3, 'The main benefit of feature branches is:', ['Isolating work in progress', 'Deleting code', 'Slowing releases', 'Avoiding tests'], 0, 'Branches isolate concurrent work.', { knowledge: 1, reasoning: 1 }, 35),
  q('sft-version-control', 4, 'A code review primarily aims to:', ['Catch issues and share knowledge', 'Slow the team', 'Replace tests', 'Reward seniority'], 0, 'Reviews find defects and transfer knowledge.', { knowledge: 1, reasoning: 1 }, 40),
  q('sft-version-control', 5, 'A teammate committed directly to main and broke CI. The best team response is:', ['Fix it fast, add branch protection and a review rule', 'Ignore the failure', 'Delete the repository', 'Blame the tooling'], 0, 'Fix plus process guardrails prevents recurrence.', { reasoning: 1, knowledge: 1, adaptability: 0.8 }, 50),
  // ���� Software Testing ��������������������������������������������������������������������������������������������������������������
  q('sft-testing', 1, 'A test that checks one function in isolation is a:', ['Unit test', 'E2E test', 'Smoke test', 'Load test'], 0, 'Unit tests target single units in isolation.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('sft-testing', 2, 'A test doubles as a fake dependency to:', ['Control behaviour deterministically', 'Slow the suite', 'Delete data', 'Skip compilation'], 0, 'Fakes make tests deterministic.', { knowledge: 1, reasoning: 1 }, 35),
  q('sft-testing', 3, 'A regression test exists to:', ['Prevent old bugs from returning', 'Speed up CI', 'Replace documentation', 'Reduce coverage'], 0, 'Regression tests guard against re-breakage.', { knowledge: 1, reasoning: 0.8 }, 35),
  q('sft-testing', 4, 'The testing pyramid recommends:', ['Many unit tests, fewer E2E tests', 'Only E2E tests', 'Only manual tests', 'Equal numbers everywhere'], 0, 'Fast unit tests form the wide base.', { knowledge: 1, reasoning: 1 }, 40),
  q('sft-testing', 5, 'A test passes today but fails randomly on CI. The most likely cause is:', ['Flakiness from shared state or timing', 'A healthy suite', 'A slow network', 'A font issue'], 0, 'Non-deterministic tests are flaky.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Refactoring & Code Quality ������������������������������������������������������������������������������������������
  q('sft-refactoring', 1, 'Refactoring changes code structure:', ['Without changing behaviour', 'And breaks features', 'And deletes tests', 'And rewrites docs'], 0, 'Refactoring preserves behaviour.', { knowledge: 1, memory: 0.8 }, 30),
  q('sft-refactoring', 2, 'Meaningful variable names improve:', ['Readability', 'Runtime speed', 'Memory usage', 'Network speed'], 0, 'Names primarily serve readers.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('sft-refactoring', 3, 'A function with five nested if-blocks and 200 lines is best described as:', ['A code smell', 'A design pattern', 'A microservice', 'A test case'], 0, 'Deep nesting and length signal complexity smells.', { knowledge: 1, reasoning: 1 }, 35),
  q('sft-refactoring', 4, 'Extracting a method improves code by:', ['Isolating one clear behaviour', 'Adding parameters', 'Duplicating logic', 'Removing tests'], 0, 'Extraction creates focused units.', { reasoning: 1, knowledge: 1 }, 40),
  q('sft-refactoring', 5, 'A legacy method is untested, complex and mission-critical. The safest improvement path is:', ['Characterise it with tests, then refactor in small steps', 'Rewrite it from scratch blindly', 'Delete it', 'Copy it into three files'], 0, 'Characterisation tests enable safe refactoring.', { reasoning: 1, knowledge: 1, adaptability: 0.8 }, 50),
  // ���� Agile Methodologies ��������������������������������������������������������������������������������������������������������
  q('sft-agile', 1, 'A sprint is:', ['A fixed timebox of development', 'An endless backlog', 'A release only', 'A hiring round'], 0, 'Sprints are timeboxed iterations.', { knowledge: 1, memory: 0.8 }, 30),
  q('sft-agile', 2, 'A retrospective focuses on:', ['Improving the process', 'Rewriting code', 'Adding features', 'Hiring staff'], 0, 'Retrospectives inspect and adapt process.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('sft-agile', 3, 'The backlog is:', ['A prioritised list of work', 'A server log', 'A backup file', 'A test report'], 0, 'The backlog holds prioritised work items.', { knowledge: 1, memory: 0.8 }, 30),
  q('sft-agile', 4, 'A team ships a feature every sprint yet users never see it. Which agile value is missed?', ['Working software that users actually use', 'Fast commit messages', 'More meetings', 'Larger teams'], 0, 'Delivery without adoption misses the value.', { reasoning: 1, knowledge: 1 }, 45),
  q('sft-agile', 5, 'A product owner adds new requests mid-sprint every day. The best response is:', ['Defer new scope to the next sprint', 'Drop all work', 'Ignore the owner', 'Double sprint length'], 0, 'Stable sprints protect delivery focus.', { reasoning: 1, knowledge: 1, adaptability: 0.8 }, 50),
  // ���� Deployment & DevOps ��������������������������������������������������������������������������������������������������������
  q('sft-deployment', 1, 'CI/CD stands for:', ['Continuous Integration / Continuous Delivery', 'Copy Install / Copy Deploy', 'Code Input / Code Output', 'Centralised Interface / Centralised Debug'], 0, 'CI/CD automates integration and delivery.', { knowledge: 1, memory: 0.8 }, 30),
  q('sft-deployment', 2, 'A blue-green deployment:', ['Runs two environments for instant rollback', 'Only changes colours', 'Requires no servers', 'Deletes the old version'], 0, 'Blue-green keeps a live standby for switching.', { knowledge: 1, reasoning: 1 }, 40),
  q('sft-deployment', 3, 'Environment variables are preferred over hardcoded secrets because they:', ['Keep secrets out of source control', 'Run faster', 'Are public', 'Are encrypted in logs'], 0, 'Env vars avoid committing secrets.', { knowledge: 1, reasoning: 1 }, 40),
  q('sft-deployment', 4, 'Canary releases:', ['Ship new code to a small user slice first', 'Ship to nobody', 'Ship everything at once', 'Skip testing'], 0, 'Canaries limit blast radius.', { knowledge: 1, reasoning: 1 }, 40),
  q('sft-deployment', 5, 'A deploy fails after a schema migration, but the migration already ran. The most important recovery concern is:', ['Data safety and reversible migrations', 'Commit message quality', 'Meeting length', 'Font choice'], 0, 'Forward-only schema changes demand careful recovery planning.', { reasoning: 1, knowledge: 1, adaptability: 0.8 }, 50),
  // ���� Maintenance & Reliability ��������������������������������������������������������������������������������������������
  q('sft-software-maintenance', 1, 'A bug report is most useful when it includes:', ['Steps to reproduce', 'The developer\'s name', 'The user\'s age', 'The office floor'], 0, 'Reproduction steps are essential.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('sft-software-maintenance', 2, 'An error appears only when a user with an empty profile logs in. This is:', ['A state-dependent bug', 'A compiler error', 'A network fault', 'A design pattern'], 0, 'Behaviour varies with prior state.', { reasoning: 1, knowledge: 1 }, 40),
  q('sft-software-maintenance', 3, 'Telemetry helps maintenance teams by:', ['Revealing behaviour in production', 'Replacing developers', 'Deleting logs', 'Slowing the app'], 0, 'Observability exposes production behaviour.', { knowledge: 1, reasoning: 0.8 }, 35),
  q('sft-software-maintenance', 4, 'Legacy code is risky to modify because:', ['Its behaviour is often undocumented', 'It is too fast', 'It uses too little memory', 'It is unreadable only'], 0, 'Unknown behaviour makes changes dangerous.', { reasoning: 1, knowledge: 1 }, 40),
  impossible('sft-software-maintenance', 'A production incident silently corrupted 200 users\' data two weeks ago, and no alert fired. Write the incident analysis as a senior engineer: hypothesise the failure modes, design the detection mechanism that should have caught it, specify the rollback versus forward-fix decision criteria, and define the permanent engineering changes.', 'A complete answer hypothesises concrete silent-corruption failure modes (partial writes, migration bugs, replication lag), designs detection (checksums, invariants, canary analysis, alerting on divergence), gives decision criteria for rollback versus forward-fix, and defines permanent changes (testing, observability, playbooks).', 'incident-analysis-and-reliability-engineering', { reasoning: 1, transfer: 1, independence: 1, curiosity: 0.7 }, 600),
];

export const softwareEngineering: R1SeedDomain = {
  slug: 'software-engineering',
  stages: [
    st(1, 'Foundations', 'Requirements and design fundamentals.'),
    st(2, 'Team Engineering', 'Version control, testing and code quality.'),
    st(3, 'Delivery', 'Agile practice and DevOps.'),
    st(4, 'Production', 'Reliability, incidents and legacy systems.'),
  ],
  skills: sftSkills,
  questions: sftQuestions,
};

// ����������������������������������������������������������������������������������������������������������������������������������������������������������

const aiSkills = [
  sk('ai-ml-basics', 'Machine Learning Fundamentals', 'Models, training, features and evaluation.', 1, 1),
  sk('ai-supervised', 'Supervised Learning', 'Classification, regression and labelled data.', 1, 2),
  sk('ai-unsupervised', 'Unsupervised Learning', 'Clustering and dimensionality reduction.', 2, 1),
  sk('ai-evaluation', 'Evaluation & Metrics', 'Accuracy, precision, recall and pitfalls.', 2, 2),
  sk('ai-neural-nets', 'Neural Networks & Deep Learning', 'Architectures, training dynamics and layers.', 3, 1),
  sk('ai-nlp', 'Natural Language Processing', 'Text representation, models and language tasks.', 3, 2),
  sk('ai-bias-ethics', 'AI Ethics & Fairness', 'Bias, transparency and responsible AI.', 4, 1),
  sk('ai-applied-ml', 'Applied ML Engineering', 'Deploying and maintaining ML systems.', 4, 2),
];

const aiQuestions = [
  // ���� ML Fundamentals ����������������������������������������������������������������������������������������������������������������
  q('ai-ml-basics', 1, 'A model learns patterns from which data?', ['Training data', 'Random noise', 'Only labels', 'Deployment logs'], 0, 'Training data drives learning.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('ai-ml-basics', 2, 'A feature is:', ['An input variable to a model', 'A model output', 'A training epoch', 'A loss function'], 0, 'Features are model inputs.', { knowledge: 1, memory: 0.8 }, 30),
  q('ai-ml-basics', 3, 'The model learns best when training data:', ['Represents the real distribution', 'Contains only one class', 'Has no labels', 'Is tiny'], 0, 'Representative data generalises best.', { reasoning: 1, knowledge: 1 }, 40),
  q('ai-ml-basics', 4, 'Splitting data into train and test sets exists to:', ['Measure generalisation', 'Speed up training', 'Save memory', 'Remove noise'], 0, 'Held-out test data estimates real-world performance.', { knowledge: 1, reasoning: 1 }, 35),
  q('ai-ml-basics', 5, 'A model trained on a dataset that no longer matches production data suffers from:', ['Distribution shift', 'Overfitting only', 'Slow GPUs', 'Poor labelling'], 0, 'Drift between training and live data degrades models.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Supervised Learning ��������������������������������������������������������������������������������������������������������
  q('ai-supervised', 1, 'Classification predicts:', ['Discrete categories', 'Continuous values', 'Cluster centroids', 'Raw pixels'], 0, 'Classification outputs discrete labels.', { knowledge: 1, memory: 0.8 }, 30),
  q('ai-supervised', 2, 'Regression predicts:', ['Continuous values', 'Categories', 'Clusters', 'Text only'], 0, 'Regression outputs continuous targets.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('ai-supervised', 3, 'Supervised learning requires:', ['Labelled examples', 'Unlabelled data only', 'No data', 'Only clusters'], 0, 'Supervision means labelled targets.', { knowledge: 1, memory: 0.8 }, 30),
  q('ai-supervised', 4, 'A spam filter trained on 90% spam examples is trained on:', ['A class-imbalanced dataset', 'A balanced dataset', 'A tiny dataset', 'An unlabelled set'], 0, 'Imbalance skews priors.', { reasoning: 1, knowledge: 1 }, 40),
  q('ai-supervised', 5, 'A tree model predicts house prices from area and location. Asking it to also predict "number of bedrooms" from the same labels is:', ['A different regression target', 'The same task', 'Impossible', 'Clustering'], 0, 'Different target = different supervised task.', { reasoning: 1, knowledge: 1 }, 40),
  // ���� Unsupervised Learning ����������������������������������������������������������������������������������������������������
  q('ai-unsupervised', 1, 'Clustering groups data by:', ['Similarity', 'Labels', 'Time stamps', 'File size'], 0, 'Clusters emerge from similarity.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('ai-unsupervised', 2, 'Which algorithm is a clustering method?', ['K-means', 'Linear regression', 'Decision tree', 'Perceptron'], 0, 'K-means partitions points into clusters.', { knowledge: 1, memory: 0.8 }, 30),
  q('ai-unsupervised', 3, 'Unsupervised learning is best suited when:', ['Data lacks labels', 'Labels are complete', 'We need exact predictions', 'We have no data'], 0, 'Unlabelled data invites unsupervised analysis.', { knowledge: 1, reasoning: 1 }, 35),
  q('ai-unsupervised', 4, 'A retailer uses purchase histories without labels to find customer segments. This is:', ['Customer segmentation via clustering', 'Supervised classification', 'Reinforcement learning', 'Regression'], 0, 'Segmentation is a classic unsupervised task.', { reasoning: 1, knowledge: 1 }, 40),
  q('ai-unsupervised', 5, 'Dimensionality reduction is most valuable when:', ['Features are many and redundant', 'Data has one feature', 'Labels are perfect', 'Clusters are known'], 0, 'Reducing redundancy simplifies modelling.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Evaluation & Metrics ������������������������������������������������������������������������������������������������������
  q('ai-evaluation', 1, 'Accuracy equals:', ['Correct predictions / total predictions', 'Errors / total', 'Precision � recall', '1 �� loss'], 0, 'Accuracy is the fraction correct.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('ai-evaluation', 2, 'In an imbalanced dataset (99% class A), a model predicting "always A" has:', ['High accuracy but useless recall for B', 'Low accuracy', 'Perfect recall', 'No metrics'], 0, 'Accuracy misleads on skewed data.', { reasoning: 1, knowledge: 1 }, 45),
  q('ai-evaluation', 3, 'Precision measures:', ['How many positive predictions were correct', 'How many positives were found', 'Total errors', 'Training time'], 0, 'Precision = TP/(TP+FP).', { knowledge: 1, memory: 0.8 }, 35),
  q('ai-evaluation', 4, 'Recall measures:', ['How many real positives were found', 'How many predictions were correct', 'Model size', 'Epoch count'], 0, 'Recall = TP/(TP+FN).', { knowledge: 1, memory: 0.8 }, 35),
  q('ai-evaluation', 5, 'A model has perfect accuracy on training data but fails on test data. This is:', ['Overfitting', 'Underfitting', 'Drift', 'Normal'], 0, 'Training-performance gap signals overfitting.', { reasoning: 1, knowledge: 1, memory: 0.6 }, 45),
  // ���� Neural Networks & Deep Learning ������������������������������������������������������������������������������
  q('ai-neural-nets', 1, 'A neuron combines inputs and applies:', ['An activation function', 'A database query', 'A sorting pass', 'A compression'], 0, 'Activations introduce nonlinearity.', { knowledge: 1, memory: 0.8 }, 30),
  q('ai-neural-nets', 2, 'Backpropagation updates weights by:', ['Propagating error backwards', 'Random guessing', 'Sorting weights', 'Dropping layers'], 0, 'Gradients flow backward through the network.', { knowledge: 1, reasoning: 1 }, 40),
  q('ai-neural-nets', 3, 'A CNN is specialised for:', ['Image-like grid data', 'Single numbers', 'Text only', 'Graphs only'], 0, 'Convolutions exploit spatial structure.', { knowledge: 1, memory: 0.8 }, 35),
  q('ai-neural-nets', 4, 'A very deep network trains slowly or poorly due to:', ['Vanishing gradients', 'Too few layers', 'Small datasets only', 'Fast hardware'], 0, 'Gradient decay impedes deep training.', { reasoning: 1, knowledge: 1 }, 40),
  q('ai-neural-nets', 5, 'A network memorises its training set perfectly. Which intervention most directly helps?', ['Regularisation and more data', 'Removing the activation', 'Halving the weights randomly', 'Removing test data'], 0, 'Regularisation combats memorisation.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Natural Language Processing ����������������������������������������������������������������������������������������
  q('ai-nlp', 1, 'Tokenisation splits text into:', ['Tokens', 'Images', 'Vectors of bytes', 'Databases'], 0, 'Tokens are the atomic text units.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('ai-nlp', 2, 'Embeddings represent words as:', ['Dense numerical vectors', 'Sorted lists', 'Audio clips', 'Compressed images'], 0, 'Embeddings encode meaning numerically.', { knowledge: 1, memory: 0.8 }, 30),
  q('ai-nlp', 3, 'A transformer attends to:', ['Relationships between all positions', 'Only the last word', 'Only nouns', 'The alphabet'], 0, 'Attention relates positions globally.', { knowledge: 1, reasoning: 1 }, 40),
  q('ai-nlp', 4, 'Sentiment analysis classifies text by:', ['Emotion or stance', 'Length', 'Font', 'Language only'], 0, 'Sentiment tasks label affect.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('ai-nlp', 5, 'A model trained on English text only will likely:', ['Fail on other languages', 'Excel at all languages', 'Ignore grammar', 'Shrink'], 0, 'Language-specific training limits transfer.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 40),
  // ���� AI Ethics & Fairness ������������������������������������������������������������������������������������������������������
  q('ai-bias-ethics', 1, 'A hiring model trained on past hires that favoured one group reproduces:', ['Historical bias', 'Perfect fairness', 'No predictions', 'Random results'], 0, 'Models inherit biased training signals.', { knowledge: 1, reasoning: 1 }, 40),
  q('ai-bias-ethics', 2, 'Fairness audits check whether a model:', ['Performs equitably across groups', 'Runs fast', 'Is small', 'Is open-source'], 0, 'Audits probe group-level equity.', { knowledge: 1, reasoning: 1 }, 40),
  q('ai-bias-ethics', 3, 'Explainability tools aim to:', ['Reveal why a model decided', 'Hide the decision', 'Accelerate training', 'Shrink models'], 0, 'Explainability surfaces decision drivers.', { knowledge: 1, memory: 0.8 }, 35),
  q('ai-bias-ethics', 4, 'Using race as a feature for loan decisions is most likely:', ['Discriminatory and legally risky', 'Always fair', 'Required by law', 'Harmless'], 0, 'Protected attributes raise fairness concerns.', { reasoning: 1, knowledge: 1 }, 40),
  q('ai-bias-ethics', 5, 'A model shows 95% accuracy overall but 55% for minority applicants. The responsible action is:', ['Investigate the gap and correct it', 'Ship it unchanged', 'Delete the data', 'Lower the threshold silently'], 0, 'Group-level gaps demand investigation.', { reasoning: 1, knowledge: 1, adaptability: 0.8 }, 50),
  // ���� Applied ML Engineering ��������������������������������������������������������������������������������������������������
  q('ai-applied-ml', 1, 'Serving a model in production is called:', ['Inference', 'Training', 'Labelling', 'Backprop'], 0, 'Production prediction is inference.', { knowledge: 1, memory: 0.8 }, 30),
  q('ai-applied-ml', 2, 'Monitoring drift means tracking:', ['Whether live data still matches training', 'GPU temperature', 'Repo size', 'Team size'], 0, 'Drift monitoring checks distributional match.', { knowledge: 1, reasoning: 1 }, 40),
  q('ai-applied-ml', 3, 'Versioning a model matters because:', ['Reproducibility requires tracking artefacts', 'Models expire weekly', 'It slows CI', 'It hides data'], 0, 'Versioned artefacts enable reproduction and rollback.', { reasoning: 1, knowledge: 1 }, 40),
  q('ai-applied-ml', 4, 'A model\'s predictions feed a customer-facing dashboard. The most important guardrail is:', ['Human review for high-stakes outputs', 'Faster training', 'Fewer features', 'Smaller logs'], 0, 'High-stakes outputs warrant oversight.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  impossible('ai-applied-ml', 'A recommendation model wins its A/B test but users complain about quality. Diagnose the metric misalignment, redesign the evaluation to include user-defined quality, and specify the model changes (objective, data, guardrails) with a validation plan that prevents Goodhart\'s law from recurring.', 'A complete answer diagnoses engagement-based metrics as a proxy failure, redesigns evaluation with user-defined quality signals (retention, satisfaction, follow-through), and specifies objective engineering, data changes and guardrails, with a validation plan (holdout on new metrics, counterfactual evaluation, monitoring) that resists Goodhart\'s law.', 'metric-design-and-model-evaluation', { reasoning: 1, transfer: 1, independence: 1, curiosity: 0.7 }, 600),
];

export const aiMl: R1SeedDomain = {
  slug: 'artificial-intelligence-and-machine-learning',
  stages: [
    st(1, 'ML Foundations', 'Core learning concepts and supervised methods.'),
    st(2, 'Unsupervised & Evaluation', 'Clustering and rigorous metrics.'),
    st(3, 'Deep Learning & NLP', 'Networks and language models.'),
    st(4, 'Responsible AI & Deployment', 'Ethics and production ML.'),
  ],
  skills: aiSkills,
  questions: aiQuestions,
};

// ����������������������������������������������������������������������������������������������������������������������������������������������������������

const dscSkills = [
  sk('dsc-data-basics', 'Data Fundamentals', 'Data types, collection and quality.', 1, 1),
  sk('dsc-statistics', 'Descriptive Statistics', 'Measures of centre, spread and distributions.', 1, 2),
  sk('dsc-probability', 'Probability', 'Rules, independence and conditional probability.', 2, 1),
  sk('dsc-inferential-statistics', 'Inferential Statistics', 'Sampling, confidence intervals and hypothesis tests.', 2, 2),
  sk('dsc-visualisation', 'Data Visualisation', 'Designing charts that communicate truthfully.', 3, 1),
  sk('dsc-exploratory-analysis', 'Exploratory Data Analysis', 'Patterns, outliers and data cleaning.', 3, 2),
  sk('dsc-correlation-causation', 'Correlation & Causation', 'Associations, confounders and experiments.', 4, 1),
  sk('dsc-communicating-insights', 'Communicating Insights', 'Turning analysis into decisions.', 4, 2),
];

const dscQuestions = [
  // ���� Data Fundamentals ������������������������������������������������������������������������������������������������������������
  q('dsc-data-basics', 1, 'A variable that can take any value in a range is:', ['Continuous', 'Categorical', 'Ordinal', 'Boolean'], 0, 'Continuous variables fill a range.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('dsc-data-basics', 2, 'A variable with categories that have no order is:', ['Nominal', 'Ordinal', 'Continuous', 'Interval'], 0, 'Nominal categories are unordered.', { knowledge: 1, memory: 0.8 }, 30),
  q('dsc-data-basics', 3, 'Survey respondents skip a question. The resulting data contains:', ['Missing values', 'Duplicate values', 'New variables', 'No data'], 0, 'Non-response produces missingness.', { knowledge: 1, reasoning: 0.8 }, 30),
  q('dsc-data-basics', 4, 'A dataset has rows for "2024" and "24" in the same year column. This is:', ['An inconsistency needing cleaning', 'Perfect data', 'A new variable', 'Unfixable'], 0, 'Format inconsistencies require cleaning.', { reasoning: 1, knowledge: 1 }, 35),
  q('dsc-data-basics', 5, 'Self-reported heights are 2 cm higher on average than measured heights. This bias is best described as:', ['Systematic measurement bias', 'Random noise', 'Missing data', 'Sampling error'], 0, 'Consistent over-reporting is systematic bias.', { reasoning: 1, knowledge: 1, accuracy: 0.6 }, 45),
  // ���� Descriptive Statistics ��������������������������������������������������������������������������������������������������
  q('dsc-statistics', 1, 'The mean is:', ['The arithmetic average', 'The middle value', 'The most common value', 'The largest value'], 0, 'The mean averages all values.', { knowledge: 1, memory: 0.8 }, 30),
  q('dsc-statistics', 2, 'The median is:', ['The middle value when sorted', 'The average', 'The mode', 'The range'], 0, 'The median splits the sorted data.', { knowledge: 1, memory: 0.8 }, 30),
  q('dsc-statistics', 3, 'Which measure is most robust to extreme outliers?', ['Median', 'Mean', 'Range', 'Sum'], 0, 'Outliers barely move the median.', { knowledge: 1, reasoning: 1 }, 35),
  q('dsc-statistics', 4, 'The standard deviation measures:', ['Spread around the mean', 'The mode', 'The sample size', 'The median'], 0, 'SD quantifies dispersion.', { knowledge: 1, memory: 0.8 }, 30),
  q('dsc-statistics', 5, 'Salaries: 20k, 22k, 24k, 26k, 300k. The mean is much larger than the median because:', ['The outlier inflates the mean', 'The median is wrong', 'The data is perfect', 'The range is small'], 0, 'Right-skewed outliers pull the mean up.', { reasoning: 1, knowledge: 1, accuracy: 0.6 }, 45),
  // ���� Probability ������������������������������������������������������������������������������������������������������������������������
  q('dsc-probability', 1, 'A fair coin lands heads. The probability of heads on the next flip is:', ['0.5', '0.25', '1', '0'], 0, 'Independent flips keep p = 0.5.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 35),
  q('dsc-probability', 2, 'Two independent events A and B each have probability 0.5. P(both) is:', ['0.25', '0.5', '1', '0.1'], 0, '0.5 � 0.5 = 0.25.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 35),
  q('dsc-probability', 3, 'P(A|B) denotes:', ['Probability of A given B', 'Probability of A and B', 'Probability of A or B', 'Probability of neither'], 0, 'Conditional probability conditions on B.', { knowledge: 1, memory: 0.8 }, 30),
  q('dsc-probability', 4, 'Rolling a die, P(even number) is:', ['1/2', '1/6', '1/3', '2/3'], 0, 'Three evens out of six faces.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 35),
  q('dsc-probability', 5, 'A bag has 3 red and 2 blue balls. Drawing one ball, P(red) then, without replacement, P(red) again is:', ['3/5 � 2/4', '3/5 � 3/5', '1', '2/5 � 2/5'], 0, 'Without replacement the numerator drops: 3/5 � 2/4.', { reasoning: 1, knowledge: 1, accuracy: 1 }, 45),
  // ���� Inferential Statistics ��������������������������������������������������������������������������������������������������
  q('dsc-inferential-statistics', 1, 'A sample is used to:', ['Estimate a population parameter', 'Replace the population', 'Guarantee truth', 'Eliminate error'], 0, 'Samples estimate population values.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('dsc-inferential-statistics', 2, 'A confidence interval quantifies:', ['Uncertainty around an estimate', 'The exact truth', 'Sample bias', 'Data size'], 0, 'CIs express estimation uncertainty.', { knowledge: 1, reasoning: 1 }, 35),
  q('dsc-inferential-statistics', 3, 'A p-value below 0.05 conventionally suggests:', ['Evidence against the null hypothesis', 'Certainty of truth', 'No evidence', 'A broken test'], 0, 'Small p-values reject the null under the convention.', { knowledge: 1, reasoning: 1, memory: 0.6 }, 40),
  q('dsc-inferential-statistics', 4, 'Larger samples generally:', ['Narrow confidence intervals', 'Widen confidence intervals', 'Increase bias', 'Remove all error'], 0, 'More data shrinks sampling uncertainty.', { reasoning: 1, knowledge: 1 }, 35),
  q('dsc-inferential-statistics', 5, 'A study of 10,000 users finds a 0.1% difference in conversion "statistically significant". The most important caveat is:', ['Significance �0� practical importance', 'The sample was too large', 'The test was wrong', 'No caveat exists'], 0, 'Tiny effects can be significant yet trivial.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Data Visualisation ����������������������������������������������������������������������������������������������������������
  q('dsc-visualisation', 1, 'A bar chart is most appropriate for:', ['Categorical comparisons', 'Raw text', 'Time-only data', 'Relationships only'], 0, 'Bars suit categorical comparisons.', { knowledge: 1, memory: 0.8 }, 30),
  q('dsc-visualisation', 2, 'A line chart best shows:', ['Trends over time', 'A single number', 'Categories', 'Missing data'], 0, 'Lines convey temporal trends.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('dsc-visualisation', 3, 'A scatter plot is ideal for:', ['Two continuous variables', 'One category', 'Three labels', 'One number'], 0, 'Scatters reveal bivariate relationships.', { knowledge: 1, memory: 0.8 }, 30),
  q('dsc-visualisation', 4, 'A chart whose y-axis starts at 400 instead of 0 can:', ['Exaggerate small differences', 'Reveal truth', 'Fix bias', 'Add data'], 0, 'Truncated axes mislead visually.', { reasoning: 1, knowledge: 1 }, 40),
  q('dsc-visualisation', 5, 'A pie chart with 12 nearly-equal slices is poor because:', ['Humans compare areas poorly', 'It is colourful', 'It is too small', 'It has labels'], 0, 'Angle/area comparison is cognitively weak.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Exploratory Data Analysis ��������������������������������������������������������������������������������������������
  q('dsc-exploratory-analysis', 1, 'Outliers are:', ['Extreme values worth investigating', 'Always errors', 'Always deleted', 'Never real'], 0, 'Outliers deserve investigation, not blind deletion.', { knowledge: 1, reasoning: 1 }, 35),
  q('dsc-exploratory-analysis', 2, 'A column of 100 values where 98 are identical is:', ['A low-variance variable', 'A normal variable', 'An error', 'An outlier'], 0, 'Near-constant columns carry little signal.', { reasoning: 1, knowledge: 1 }, 35),
  q('dsc-exploratory-analysis', 3, 'An EDA chart that reveals a gap between two groups is:', ['A useful pattern finding', 'A mistake', 'Proof of causation', 'A p-value'], 0, 'EDA surfaces patterns for follow-up.', { reasoning: 1, knowledge: 1 }, 35),
  q('dsc-exploratory-analysis', 4, 'Before modelling, duplicate rows should be:', ['Checked and handled deliberately', 'Ignored', 'Multiplied', 'Renamed'], 0, 'Deduping requires judgement, not automation.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 40),
  q('dsc-exploratory-analysis', 5, 'A data analyst finds the correlation between two variables changes sign after filtering. The best label for this phenomenon is:', ['Simpson\'s paradox', 'Central limit theorem', 'Regression to the mean', 'Overfitting'], 0, 'Grouping changes associations � Simpson\'s paradox.', { knowledge: 1, reasoning: 1, memory: 0.6 }, 50),
  // ���� Correlation & Causation ������������������������������������������������������������������������������������������������
  q('dsc-correlation-causation', 1, 'Correlation measures:', ['Association strength', 'Causation', 'Sample size', 'Bias'], 0, 'Correlation is association, not cause.', { knowledge: 1, memory: 0.8 }, 30),
  q('dsc-correlation-causation', 2, 'Ice cream sales and drowning deaths rise together in summer. The confounder is:', ['Hot weather', 'Ice cream', 'Drowning', 'No confounder'], 0, 'Seasonal temperature drives both.', { reasoning: 1, knowledge: 1 }, 40),
  q('dsc-correlation-causation', 3, 'A randomised controlled trial establishes causation because:', ['Random assignment balances confounders', 'It is fast', 'It is cheap', 'It uses big data'], 0, 'Randomisation controls confounding.', { knowledge: 1, reasoning: 1 }, 40),
  q('dsc-correlation-causation', 4, 'A "correlation of 1" means:', ['Perfect linear association', 'Causation', 'No association', 'Data errors'], 0, 'r = 1 is perfect linearity, not causation.', { knowledge: 1, reasoning: 1, memory: 0.6 }, 40),
  q('dsc-correlation-causation', 5, 'An observational study finds medication users live longer. Before concluding the drug works, the analyst should check:', ['Whether healthier people were already more likely to take it', 'The drug\'s colour', 'The study\'s filename', 'Nothing'], 0, 'Confounding by indication is the classic threat.', { reasoning: 1, knowledge: 1, adaptability: 0.8 }, 50),
  // ���� Communicating Insights ��������������������������������������������������������������������������������������������������
  q('dsc-communicating-insights', 1, 'An executive report should lead with:', ['The key insight and recommendation', 'Raw SQL', 'Every number', 'The data dictionary'], 0, 'Decision-makers need the headline first.', { knowledge: 1, reasoning: 1 }, 35),
  q('dsc-communicating-insights', 2, 'Reporting "churn rose 5%" without the baseline is:', ['Misleading without context', 'Perfect', 'Too detailed', 'Scientific'], 0, 'Context-free numbers mislead.', { reasoning: 1, knowledge: 1 }, 35),
  q('dsc-communicating-insights', 3, 'A dashboard is most useful when it:', ['Answers known questions with fresh data', 'Shows every column', 'Never changes', 'Has no filters'], 0, 'Purpose-driven dashboards support decisions.', { knowledge: 1, reasoning: 1 }, 40),
  q('dsc-communicating-insights', 4, 'An analyst hides a failing metric and shows only wins. This violates:', ['Honesty in reporting', 'Dashboard design', 'Sampling', 'Version control'], 0, 'Selective reporting misleads stakeholders.', { reasoning: 1, knowledge: 1 }, 40),
  impossible('dsc-communicating-insights', 'A retailer asks which store layout increases sales, but you only have observational data. Construct the full analysis: state the estimand, identify confounding and selection bias, choose an identification strategy, specify the statistical model and sensitivity analyses, and write the decision memo with the exact language you would use to the CEO.', 'A complete answer defines the estimand, analyses confounders (store traits, timing, marketing) and selection bias, picks an identification strategy (difference-in-differences, matching, instrumental variables), specifies model and sensitivity analyses, and writes a memo whose causal language is honest.', 'causal-inference-and-communication', { reasoning: 1, transfer: 1, independence: 1, curiosity: 0.7 }, 600),
];

export const dataScience: R1SeedDomain = {
  slug: 'data-science-and-statistics',
  stages: [
    st(1, 'Data & Description', 'Data fundamentals and descriptive statistics.'),
    st(2, 'Probability & Inference', 'Probability and statistical inference.'),
    st(3, 'Analysis & Visualisation', 'EDA and truthful charting.'),
    st(4, 'Insight & Decisions', 'Causation and communication.'),
  ],
  skills: dscSkills,
  questions: dscQuestions,
};

// ����������������������������������������������������������������������������������������������������������������������������������������������������������

const cybSkills = [
  sk('cyb-security-basics', 'Security Fundamentals', 'CIA triad, threats and risk basics.', 1, 1),
  sk('cyb-cryptography', 'Cryptography', 'Encryption, hashing and key management.', 1, 2),
  sk('cyb-network-security', 'Network Security', 'Firewalls, segmentation and monitoring.', 2, 1),
  sk('cyb-web-security', 'Web Application Security', 'OWASP classes of vulnerabilities.', 2, 2),
  sk('cyb-access-control', 'Identity & Access Control', 'Authentication, authorisation and privilege.', 3, 1),
  sk('cyb-operations', 'Security Operations', 'Detection, incident response and forensics.', 3, 2),
  sk('cyb-risk-governance', 'Risk & Governance', 'Frameworks, compliance and risk management.', 4, 1),
  sk('cyb-secure-development', 'Secure Development', 'Threat modelling and security in the SDLC.', 4, 2),
];

const cybQuestions = [
  // ���� Security Fundamentals ����������������������������������������������������������������������������������������������������
  q('cyb-security-basics', 1, 'The CIA triad stands for:', ['Confidentiality, Integrity, Availability', 'Control, Identity, Access', 'Crypto, Internet, Apps', 'Code, IDs, Assets'], 0, 'CIA defines the core security goals.', { knowledge: 1, memory: 0.8 }, 30),
  q('cyb-security-basics', 2, 'Phishing is:', ['A social engineering attack', 'A firewall rule', 'A backup strategy', 'A patch'], 0, 'Phishing deceives users via crafted messages.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('cyb-security-basics', 3, 'Which principle limits damage when one account is compromised?', ['Least privilege', 'Maximum access', 'Open ports', 'Shared passwords'], 0, 'Least privilege restricts blast radius.', { knowledge: 1, reasoning: 1 }, 35),
  q('cyb-security-basics', 4, 'An attacker exploits a known unpatched server. Which control directly addresses this?', ['Patch management', 'Strong passwords', 'Email filtering', 'Screen locks'], 0, 'Patching closes known vulnerabilities.', { knowledge: 1, reasoning: 1 }, 35),
  q('cyb-security-basics', 5, 'A ransomware infection encrypts files and demands payment. The best preventive posture is:', ['Offline, tested backups plus recovery drills', 'Paying immediately', 'Ignoring it', 'Disconnecting one PC'], 0, 'Restorable backups neutralise ransom demands.', { reasoning: 1, knowledge: 1, adaptability: 0.8 }, 50),
  // ���� Cryptography ����������������������������������������������������������������������������������������������������������������������
  q('cyb-cryptography', 1, 'Encryption transforms data to:', ['Hide it from unauthorised readers', 'Delete it', 'Speed it up', 'Compress it'], 0, 'Encryption provides confidentiality.', { knowledge: 1, memory: 0.8 }, 30),
  q('cyb-cryptography', 2, 'A hash function produces:', ['A fixed-length digest', 'An encrypted message', 'A random password', 'A key pair'], 0, 'Hashes yield fixed-size digests.', { knowledge: 1, memory: 0.8 }, 30),
  q('cyb-cryptography', 3, 'Which property makes hashes suitable for password storage?', ['One-wayness', 'Reversibility', 'Speed', 'Compactness only'], 0, 'One-way hashes resist inversion.', { knowledge: 1, reasoning: 1 }, 40),
  q('cyb-cryptography', 4, 'Public-key cryptography uses:', ['Two keys: public and private', 'One shared secret', 'No keys', 'A password'], 0, 'Asymmetric crypto pairs public and private keys.', { knowledge: 1, memory: 0.8 }, 35),
  q('cyb-cryptography', 5, 'An attacker records an encrypted login and replays it. The defence is:', ['Nonces or timestamps in the protocol', 'Longer passwords', 'More RAM', 'Bigger keys only'], 0, 'Replay protection requires freshness.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Network Security ��������������������������������������������������������������������������������������������������������������
  q('cyb-network-security', 1, 'A firewall primarily:', ['Filters traffic by rules', 'Encrypts disks', 'Backs up files', 'Updates software'], 0, 'Firewalls enforce traffic policy.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('cyb-network-security', 2, 'Segmenting a network into zones:', ['Limits lateral movement', 'Increases speeds', 'Removes passwords', 'Deletes logs'], 0, 'Segmentation contains breaches.', { knowledge: 1, reasoning: 1 }, 35),
  q('cyb-network-security', 3, 'A VPN tunnel provides:', ['Encrypted communication over untrusted networks', 'Faster internet', 'Free storage', 'Antivirus'], 0, 'VPNs encrypt traffic in transit.', { knowledge: 1, memory: 0.8 }, 30),
  q('cyb-network-security', 4, 'An intrusion detection system:', ['Alerts on suspicious activity', 'Blocks all traffic', 'Stores passwords', 'Replaces firewalls'], 0, 'IDS watches and alerts; IPS blocks.', { knowledge: 1, reasoning: 1 }, 35),
  q('cyb-network-security', 5, 'A host inside the trusted zone starts beaconing to a known command server. The correct classification is:', ['A compromised host needing isolation', 'Normal traffic', 'A backup job', 'A user error'], 0, 'C2 beacons signal compromise.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Web Application Security ����������������������������������������������������������������������������������������������
  q('cyb-web-security', 1, 'SQL injection happens when:', ['User input is concatenated into SQL queries', 'The database is too big', 'CSS is invalid', 'The server restarts'], 0, 'Unsafe query building enables injection.', { knowledge: 1, reasoning: 1 }, 40),
  q('cyb-web-security', 2, 'Which defence reliably prevents SQL injection?', ['Parameterised queries', 'Hiding error pages', 'Longer URLs', 'More indexes'], 0, 'Parameterisation separates data from code.', { knowledge: 1, memory: 0.8 }, 35),
  q('cyb-web-security', 3, 'Stored XSS occurs when:', ['Untrusted input is stored and rendered unescaped', 'A server crashes', 'Cookies expire', 'HTTPS is off'], 0, 'Persisted payloads execute in other browsers.', { knowledge: 1, reasoning: 1 }, 40),
  q('cyb-web-security', 4, 'Session fixation and CSRF both target:', ['How the app trusts sessions', 'The database schema', 'Network speed', 'Server logs'], 0, 'Both abuse session trust.', { knowledge: 1, reasoning: 1 }, 40),
  q('cyb-web-security', 5, 'A developer stores plaintext passwords in the database. The recommended fix is:', ['Hash with salt using a slow algorithm', 'Encode with base64', 'Shorten them', 'Log them'], 0, 'Salted slow hashing protects credentials.', { reasoning: 1, knowledge: 1, adaptability: 0.8 }, 50),
  // ���� Identity & Access Control ��������������������������������������������������������������������������������������������
  q('cyb-access-control', 1, 'MFA adds:', ['A second authentication factor', 'More storage', 'Faster login', 'New fonts'], 0, 'Multiple factors raise assurance.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('cyb-access-control', 2, 'RBAC stands for:', ['Role-Based Access Control', 'Random Backup Access Control', 'Remote Basic Authentication', 'Reverse Boot Access'], 0, 'RBAC grants access by role.', { knowledge: 1, memory: 0.8 }, 30),
  q('cyb-access-control', 3, 'A former employee still has valid credentials. The control that matters most is:', ['Timely revocation of access', 'Stronger firewalls', 'Disk encryption', 'Log retention'], 0, 'Revocation closes the loop on departures.', { reasoning: 1, knowledge: 1 }, 40),
  q('cyb-access-control', 4, 'Session tokens should be:', ['Random, signed and kept server-side', 'The user\'s name', 'Short and static', 'Stored in URLs'], 0, 'Strong tokens resist forgery and theft.', { knowledge: 1, reasoning: 1 }, 40),
  q('cyb-access-control', 5, 'An admin account uses "admin123" shared by 30 staff. Which set of changes is most effective?', ['Unique strong credentials, MFA and least-privilege roles', 'Rename the account', 'Change the password monthly to another shared one', 'Disable logging'], 0, 'Credentials plus privilege hygiene beat renaming.', { reasoning: 1, knowledge: 1, adaptability: 0.8 }, 50),
  // ���� Security Operations ��������������������������������������������������������������������������������������������������������
  q('cyb-operations', 1, 'An incident response plan should be:', ['Prepared, practised and documented', 'Written during the breach', 'Secret', 'Optional'], 0, 'Preparation precedes effective response.', { knowledge: 1, reasoning: 1 }, 35),
  q('cyb-operations', 2, 'Forensic imaging creates:', ['A bit-for-bit copy of evidence', 'A summary report', 'A backup of emails', 'A firewall rule'], 0, 'Imaging preserves evidence integrity.', { knowledge: 1, memory: 0.8 }, 30),
  q('cyb-operations', 3, 'Containment aims to:', ['Stop the attack from spreading', 'Delete all logs', 'Announce publicly first', 'Reboot everything'], 0, 'Containment limits the blast radius.', { knowledge: 1, reasoning: 1 }, 35),
  q('cyb-operations', 4, 'Logs are most valuable for an incident when they are:', ['Centralised, retained and tamper-resistant', 'Deleted weekly', 'Stored on the compromised host only', 'Encrypted away'], 0, 'Central tamper-resistant logs survive compromise.', { reasoning: 1, knowledge: 1 }, 40),
  q('cyb-operations', 5, 'After a breach, an organisation rebuilds systems from backups but reuses the same admin passwords. The most likely outcome is:', ['Re-compromise through the same vector', 'Complete safety', 'Faster performance', 'No change'], 0, 'Unchanged credentials re-admit attackers.', { reasoning: 1, knowledge: 1, adaptability: 0.8 }, 50),
  // ���� Risk & Governance ������������������������������������������������������������������������������������������������������������
  q('cyb-risk-governance', 1, 'Risk is usually expressed as:', ['Likelihood � impact', 'Threats only', 'Assets only', 'Budget'], 0, 'Risk combines probability and consequence.', { knowledge: 1, memory: 0.8 }, 30),
  q('cyb-risk-governance', 2, 'A security framework (e.g., NIST CSF) provides:', ['A structured set of practices', 'A legal verdict', 'A firewall product', 'A backup tool'], 0, 'Frameworks organise security practice.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('cyb-risk-governance', 3, 'Accepting a risk means:', ['Documenting it as a deliberate decision', 'Ignoring it forever', 'Fixing it immediately', 'Insuring it'], 0, 'Formal acceptance records deliberate tolerance.', { knowledge: 1, reasoning: 1 }, 40),
  q('cyb-risk-governance', 4, 'Compliance with a regulation:', ['Does not guarantee security', 'Guarantees no breaches', 'Replaces risk assessment', 'Removes controls'], 0, 'Compliance is a floor, not full security.', { reasoning: 1, knowledge: 1 }, 40),
  q('cyb-risk-governance', 5, 'A company stores customer PII for no business need. The best governance action is:', ['Delete it (data minimisation)', 'Copy it to more servers', 'Sell it', 'Ignore it'], 0, 'Minimising data reduces breach exposure.', { reasoning: 1, knowledge: 1, adaptability: 0.8 }, 50),
  // ���� Secure Development ����������������������������������������������������������������������������������������������������������
  q('cyb-secure-development', 1, 'Threat modelling asks:', ['What could go wrong and how do we defend it?', 'How fast is the build?', 'How many tests exist?', 'Who owns the repo?'], 0, 'Threat modelling precedes secure design.', { knowledge: 1, reasoning: 1 }, 35),
  q('cyb-secure-development', 2, 'Security testing early in the SDLC is:', ['Cheaper than fixing late', 'Impossible', 'Optional', 'Only for audits'], 0, 'Shift-left security reduces cost.', { knowledge: 1, reasoning: 1 }, 35),
  q('cyb-secure-development', 3, 'Dependency scanning finds:', ['Vulnerable libraries', 'Bugs in logic', 'Slow queries', 'Design flaws'], 0, 'Scanners flag known library CVEs.', { knowledge: 1, memory: 0.8 }, 30),
  q('cyb-secure-development', 4, 'A developer stores API keys in the repository. The fix is:', ['Use a secret manager and rotate keys', 'Base64-encode them', 'Rename them', 'Cache them'], 0, 'Secret managers keep credentials out of code.', { reasoning: 1, knowledge: 1 }, 40),
  impossible('cyb-secure-development', 'Design a secure upload-and-share feature for a web application holding sensitive documents. Produce a threat model (assets, adversaries, attack surface), the layered controls (transport, storage, access, injection, denial of service), the failure modes you accept, and a penetration-testing plan that would validate the design.', 'A complete answer has a threat model with trust boundaries and adversary capabilities; layered controls (TLS, encryption at rest, signed URLs, input validation, access control, rate limiting, sandboxed processing); explicit residual risks; and a realistic penetration-testing plan covering auth bypass, traversal, malicious uploads and denial of service.', 'threat-modelling-and-security-design', { reasoning: 1, transfer: 1, independence: 1, curiosity: 0.7 }, 600),
];

export const cybersecurity: R1SeedDomain = {
  slug: 'cybersecurity',
  stages: [
    st(1, 'Foundations', 'Core security goals, threats and crypto.'),
    st(2, 'Defence Layers', 'Network and application security.'),
    st(3, 'Identity & Operations', 'Access control and incident response.'),
    st(4, 'Strategy & Development', 'Risk, governance and secure builds.'),
  ],
  skills: cybSkills,
  questions: cybQuestions,
};