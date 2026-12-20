import type { ProjectEdge, ProjectNode, RingDefinition } from '../src/types';

const milestones = [
  'C fundamentals',
  'Algorithms and programming',
  'Python and system administration',
  'Concurrency, algorithms and AI',
  'Networking, AI and game development',
  'Software engineering',
  'Final projects',
];

export const newRings: RingDefinition[] = milestones.map((label, index) => ({
  id: 'milestone-' + index,
  label: 'Milestone ' + index + ' — ' + label,
  radius: index * 4.8,
}));

const project = (milestone: number, id: string, title: string, technologies: string[], description: string): ProjectNode => ({
  id, title, category: 'core', ringId: 'milestone-' + milestone,
  status: 'completed', role: '42 project', technologies, description,
});

const pythonModules = Array.from({ length: 11 }, (_, index) => {
  const number = String(index).padStart(2, '0');
  return {
    ...project(2, 'python-' + number, 'Python Module ' + number, ['Python'],
      'Part of Python Modules 00–10, covering OOP, data structures, design patterns and validation.'),
    cluster: index <= 3 ? 'Python 00–03' : index <= 7 ? 'Python 04–07' : 'Python 08–10',
    glyph: number,
  };
});

export const newCatalogue: ProjectNode[] = [
  project(0, 'libft', 'Libft', ['C'], 'Standard library, pointers, memory management and linked lists.'),
  project(1, 'ft_printf', 'ft_printf', ['C'], 'Variadic functions and formatted output.'),
  project(1, 'get-next-line', 'get_next_line', ['C'], 'File descriptors, buffering and static variables.'),
  project(1, 'push-swap', 'push_swap', ['C'], 'Sorting algorithms, stacks and complexity analysis.'),
  project(2, 'born2beroot', 'Born2beroot', ['Bash', 'Linux'], 'Virtualization, SSH, firewall and system administration.'),
  ...pythonModules,
  project(2, 'a-maze-ing', 'A-Maze-ing', ['Python'], 'Maze generation and solving, DFS, BFS, visualization and reusable packages.'),
  project(3, 'codexion', 'Codexion', ['C'], 'Multithreading, mutexes, resource scheduling and deadlock prevention.'),
  project(3, 'fly-in', 'Fly-in', ['Python'], 'Multi-agent drone simulation, graph traversal, pathfinding and resource constraints.'),
  project(3, 'call-me-maybe', 'Call Me Maybe', ['Python'], 'LLM function calling, constrained decoding, token generation and JSON schemas.'),
  project(4, 'netpractice', 'NetPractice', ['Networking'], 'TCP/IP, subnetting and routing.'),
  project(4, 'rag-against-the-machine', 'RAG Against the Machine', ['Python'], 'Document indexing, chunking, information retrieval, BM25 and LLM-generated answers.'),
  project(4, 'pac-man', 'Pac-Man', ['Python'], 'Game development, OOP, graphical rendering, pathfinding and collision detection.'),
  project(5, 'inception', 'Inception', ['Docker', 'Bash'], 'Containerization, Docker Compose, TLS and infrastructure.'),
  project(5, 'treenity', 'Treenity', ['C++17', 'Go'], 'Client-server architecture, IPC, concurrency and custom data structures.'),
  project(5, 'the-answer-protocol', 'The Answer Protocol', ['Language choice'], 'TCP sockets, a custom communication protocol and a multiplayer adventure game.'),
  project(5, 'agent-smith', 'Agent Smith', ['Python'], 'Autonomous AI agents, MCP, sandboxed code execution, ReAct, MBPP and SWE-bench.'),
  project(6, 'ft_resume', 'ft_resume', [], 'Professional CV preparation.'),
  project(6, 'ft_transcendence', 'ft_transcendence', ['Technology choice'], 'Full-stack development, authentication, databases, deployment and teamwork.'),
];

// Illustrative graph connections, not official course prerequisites.
const links: [string, string][] = [
  ['libft', 'ft_printf'], ['libft', 'get-next-line'],
  ['ft_printf', 'push-swap'], ['push-swap', 'born2beroot'],
  ['get-next-line', 'python-00'],
  ...pythonModules.slice(1).map((node, i): [string, string] => [pythonModules[i].id, node.id]),
  ['python-10', 'a-maze-ing'],
  ['born2beroot', 'codexion'], ['a-maze-ing', 'fly-in'], ['python-10', 'call-me-maybe'],
  ['codexion', 'netpractice'], ['call-me-maybe', 'rag-against-the-machine'], ['fly-in', 'pac-man'],
  ['netpractice', 'inception'], ['codexion', 'treenity'], ['netpractice', 'the-answer-protocol'],
  ['rag-against-the-machine', 'agent-smith'], ['inception', 'ft_resume'],
  ['treenity', 'ft_transcendence'], ['the-answer-protocol', 'ft_transcendence'],
  ['agent-smith', 'ft_transcendence'], ['pac-man', 'ft_transcendence'],
];

export const newEdges: ProjectEdge[] = links.map(([from, to]) => ({ from, to }));
