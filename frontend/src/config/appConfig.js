/**
 * Central Frontend Configuration for Hackathon Customization.
 * Modify appName, domainLabel, navItems, and examplePrompts here
 * to rebrand or adapt the UI to any domain without touching page logic.
 */
export const appConfig = {
  appName: 'Nexorix AI Engine',
  appShortName: 'Nexorix',
  appTagline: 'RAG & AI Agent Platform',
  domainLabel: 'Domain-Independent Core',
  defaultTheme: 'dark',
  navItems: [
    { path: '/', label: 'Dashboard', icon: 'LayoutDashboard' },
    { path: '/chat', label: 'AI Assistant', icon: 'MessageSquare' },
    { path: '/knowledge-base', label: 'Knowledge Base', icon: 'Database' },
    { path: '/agents', label: 'AI Agents', icon: 'Bot' },
    { path: '/tasks', label: 'Tasks', icon: 'CheckSquare' },
    { path: '/logs', label: 'Execution Logs', icon: 'Activity' },
    { path: '/settings', label: 'Settings', icon: 'Settings' },
  ],
  chatModes: [
    {
      id: 'general',
      label: 'General AI',
      description: 'Direct Gemini LLM conversation without document retrieval',
    },
    {
      id: 'rag',
      label: 'RAG Mode',
      description: 'Semantic search over uploaded knowledge base with citations',
    },
    {
      id: 'agent',
      label: 'AI Agent Mode',
      description: 'Autonomous Gemini function calling with tool execution & approval gates',
    },
  ],
  quickPrompts: {
    general: [
      'Explain how Retrieval-Augmented Generation reduces hallucinations.',
      'Suggest a hackathon pitch structure for an AI operations platform.',
    ],
    rag: [
      'What is the annual leave policy?',
      'What are the expense reimbursement limits and submission deadlines?',
      'Who is eligible for fully remote work?',
    ],
    agent: [
      'Find the leave policy, summarize it and create a follow-up task.',
      'Calculate the annual leave accrued over 8 months at 1.5 days per month and generate a report.',
    ],
  },
};
