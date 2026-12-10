import { Type } from '@google/genai';

export const reportTool = {
  name: 'generate_report',
  description:
    'Generate a clean, structured Markdown report from retrieved knowledge and analysis results.',
  requiresApproval: false,
  parameters: {
    type: Type.OBJECT,
    properties: {
      title: {
        type: Type.STRING,
        description: 'Report title.',
      },
      summary: {
        type: Type.STRING,
        description: 'Executive summary of the report.',
      },
      sections: {
        type: Type.ARRAY,
        description: 'Structured report sections.',
        items: {
          type: Type.OBJECT,
          properties: {
            heading: {
              type: Type.STRING,
              description: 'Section heading.',
            },
            content: {
              type: Type.STRING,
              description: 'Section body content in Markdown.',
            },
          },
          required: ['heading', 'content'],
        },
      },
      sources: {
        type: Type.ARRAY,
        description: 'Optional list of cited source references.',
        items: {
          type: Type.STRING,
        },
      },
    },
    required: ['title', 'summary', 'sections'],
  },
  validate(args) {
    if (!args || typeof args !== 'object') {
      return { valid: false, error: 'Arguments must be an object.' };
    }

    const title = typeof args.title === 'string' ? args.title.trim() : '';
    const summary = typeof args.summary === 'string' ? args.summary.trim() : '';
    if (!title) {
      return { valid: false, error: 'Argument "title" is required.' };
    }
    if (!summary) {
      return { valid: false, error: 'Argument "summary" is required.' };
    }
    if (!Array.isArray(args.sections) || args.sections.length === 0) {
      return { valid: false, error: 'Argument "sections" must be a non-empty array.' };
    }

    const sanitizedSections = [];
    for (const section of args.sections.slice(0, 12)) {
      const heading = typeof section?.heading === 'string' ? section.heading.trim() : '';
      const content = typeof section?.content === 'string' ? section.content.trim() : '';
      if (!heading || !content) {
        return {
          valid: false,
          error: 'Each section must include non-empty "heading" and "content" strings.',
        };
      }
      sanitizedSections.push({ heading, content });
    }

    const sources = Array.isArray(args.sources)
      ? args.sources
          .filter((s) => typeof s === 'string' && s.trim().length > 0)
          .map((s) => s.trim())
          .slice(0, 20)
      : [];

    return {
      valid: true,
      sanitizedArgs: {
        title: title.slice(0, 200),
        summary: summary.slice(0, 2000),
        sections: sanitizedSections,
        sources,
      },
    };
  },
  async execute(args) {
    const generatedAt = new Date().toISOString();
    const lines = [
      `# ${args.title}`,
      `_Generated: ${generatedAt}_`,
      '',
      '## Executive Summary',
      args.summary,
      '',
    ];

    for (const section of args.sections) {
      lines.push(`## ${section.heading}`, section.content, '');
    }

    if (args.sources.length > 0) {
      lines.push('## Sources & Citations');
      for (const source of args.sources) {
        lines.push(`- ${source}`);
      }
      lines.push('');
    }

    const markdown = lines.join('\n');

    return {
      success: true,
      data: {
        title: args.title,
        generatedAt,
        sectionCount: args.sections.length,
        markdown,
      },
      error: null,
    };
  },
};
