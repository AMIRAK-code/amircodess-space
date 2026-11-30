// Resume content, translated from Amir's FlowCV resume (January 2026).
export const profile = {
  name: 'Amirhossein Akbari',
  title: 'Multidisciplinary Software Engineer & Creative Lead',
  location: 'Turin, Italy',
  email: 'm.a.moein1380@gmail.com',
  website: 'https://amircodess.com',
  github: 'https://github.com/AMIRAK-code',
  summary:
    'Multidisciplinary software engineer and creative lead with a strong command of high-performance systems programming (C/C++) ' +
    'and emerging Web3 technologies (Solidity, Rust). Skilled at bridging complex backend logic and user-centred front-end design. ' +
    'Proven experience in AI prompt engineering, network administration and leading technical teams. ' +
    'A proactive problem solver who delivers end-to-end, from deploying smart contracts to producing professional video documentation.',
};

export const skills = [
  { group: 'High performance', icon: '⚡', items: ['C', 'C++', 'Rust (emerging)', 'Java'] },
  { group: 'Front-end', icon: '🎨', items: ['HTML5', 'CSS3', 'Responsive web design', 'UI/UX principles'] },
  { group: 'Infrastructure', icon: '🛰️', items: ['Network+', 'TCP/IP', 'Security protocols', 'Linux/Unix'] },
  { group: 'Web3 & scripting', icon: '⛓️', items: ['Solidity (smart contracts)', 'Python (automation/AI)', 'JavaScript'] },
  { group: 'AI & workflow', icon: '🤖', items: ['Prompt engineering', 'LLM integration', 'AI-assisted coding'] },
  { group: 'Creative & soft skills', icon: '🎬', items: ['Video editing', 'Content creation', 'Agile leadership', 'Project coordination'] },
];

export const projects = [
  {
    name: 'Blockchain / crypto project',
    tag: 'Concept / prototype',
    icon: '⛓️',
    points: [
      'Wrote smart contracts in Solidity (NFT, token-transfer and voting concepts).',
      'Explored Rust integration for performance optimisation.',
      'Built a sample crypto exchange and a BTC advisor using AI integration.',
    ],
  },
  {
    name: 'Systems / C++ project',
    tag: 'Systems',
    icon: '🧠',
    points: [
      'Developed a high-efficiency C++ application focused on memory management and pointers.',
      'Led a code review session, walking junior colleagues through the logic.',
    ],
  },
  {
    name: 'Creative technical demos',
    tag: 'Creative',
    icon: '🎬',
    points: [
      'Produced and edited high-quality video tutorials explaining complex programming concepts (Python/AI) for team onboarding.',
      'Designed the UI/UX of the companion web documentation.',
      'Highly collaborative team player, autonomous on complex tasks under tight deadlines.',
    ],
  },
];

// Used only if GitHub can't be reached.
export const fallbackRepos = ['amircodess-space', 'OFFICE-3D-HUB', 'REfluenz-app', 'EXAMassist', 'vibeassist', 'TEchCERT', 'fundable-mvp-t1', 'NUCLEAR-HMI-TWIN', 'inRebusED-redesign-website', 'walkscape'];

export const experience = [
  { role: 'Logistics', org: 'Regis', when: '2024 – 2025', where: 'Turin, Italy', icon: '📦', text: '' },
  { role: 'Tech Advisor', org: 'Techna', when: '2021 – 2022', where: 'Iran', icon: '📰', text: 'Technical specialist for an online magazine.' },
];

export const education = [
  {
    title: 'BSc in Computer Engineering',
    org: 'Politecnico di Torino',
    when: '2026',
    where: 'Turin, Italy',
    text: 'Relevant coursework: Object-Oriented Programming (Java), System Programming (C/C++), Algorithms and Data Structures, Computer Network Architectures.',
  },
  {
    title: 'Digital Horizons',
    org: 'ENAIP Piemonte',
    when: '10/2025',
    where: 'Turin, Italy',
    text: 'SQL, JavaScript, Python, PHP.',
  },
];

export const languages = [
  { name: 'English', level: 'C1 · Professional proficiency', fill: 5 },
  { name: 'Italian', level: 'B1/B2 · Intermediate', fill: 3.5 },
];
