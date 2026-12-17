export const appConfig = {
  appName: 'RAG Shield',
  appShortName: 'RAG Shield',
  appTagline: 'Trusted Documents. Verified Evidence. Reliable AI Answers.',
  domainLabel: 'PS 2.2 • Poisoning Defense',
  defaultTheme: 'dark',
  navItems: [
    { path: '/', label: 'Dashboard', icon: 'LayoutDashboard' },
    { path: '/upload', label: 'Document Upload', icon: 'UploadCloud' },
    { path: '/verification', label: 'Verification Results', icon: 'ShieldCheck' },
    { path: '/chat', label: 'AI Chat', icon: 'MessageSquare' },
    { path: '/library', label: 'Document Library', icon: 'FolderLock' },
    { path: '/evaluation', label: 'Evaluation', icon: 'BarChart3' },
    { path: '/settings', label: 'Settings', icon: 'Settings' },
  ],
  supportedLanguages: [
    { code: 'auto', label: 'Auto-Detect' },
    { code: 'en', label: 'English' },
    { code: 'ta', label: 'Tamil (தமிழ்)' },
    { code: 'hi', label: 'Hindi (हिन्दी)' },
    { code: 'te', label: 'Telugu (తెలుగు)' },
    { code: 'ml', label: 'Malayalam (മലയാളം)' },
    { code: 'kn', label: 'Kannada (ಕನ್ನಡ)' },
  ],
  chatModes: [
    {
      id: 'rag',
      label: 'Verified RAG',
      description: 'Evidence-grounded Q&A over selected documents with page citations',
    },
    {
      id: 'agent',
      label: 'AI Agent',
      description: 'Multi-step verification & analysis assistant with approval gates',
    },
    {
      id: 'general',
      label: 'General AI',
      description: 'Direct assistant conversation without document retrieval',
    },
  ],
  quickPrompts: {
    rag: [
      'What is the minimum attendance requirement?',
      'Are there any conflicting values or modified rules across the selected documents?',
      'Summarize the eligibility criteria with page numbers.',
    ],
    agent: [
      'Search the selected documents for key thresholds and generate an audit summary.',
      'Find conflicting clauses across the documents and create a review task.',
    ],
    general: [
      'How does RAG Shield detect knowledge base poisoning?',
      'Explain why fingerprint mismatches alone do not prove tampering.',
    ],
  },
};
