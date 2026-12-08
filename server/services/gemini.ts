import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

export interface IncidentEvidenceInput {
  incidentCode: string;
  locality: string;
  complaintCount: number;
  evidenceLevel: string;
  firstReportAt: string;
  latestReportAt: string;
  complaints: Array<{
    code: string;
    title: string;
    description: string;
    reportedAt: string;
    weatherSummary?: string;
    weatherRisk?: string;
  }>;
}

export interface GeminiIncidentAnalysis {
  summary: string;
  recommendedActions: string[];
  disclaimer: string;
}

export async function analyzeIncidentWithGemini(
  input: IncidentEvidenceInput
): Promise<GeminiIncidentAnalysis> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey.trim() === '') {
    throw new Error(
      'GEMINI_API_KEY is not configured in the server environment. Configure it in Settings > Secrets to generate AI incident summaries.'
    );
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const evidenceLines = input.complaints
    .slice(0, 20)
    .map(
      (c, i) =>
        `${i + 1}. [${c.code}] (${c.reportedAt}) "${c.title}" - ${c.description.slice(0, 240)}${
          c.weatherSummary ? ` | Weather: ${c.weatherSummary} (${c.weatherRisk})` : ''
        }`
    )
    .join('\n');

  const prompt = `You are an electricity utility operations triage analyst reviewing anonymized resident outage reports grouped by deterministic spatial clustering.
CRITICAL RULE: Do NOT declare or confirm an outage as definitively happening. Frame all observations strictly as evidence from clustered resident reports pending administrator and field technician verification.

Incident Code: ${input.incidentCode}
Locality: ${input.locality}
Clustered Reports: ${input.complaintCount}
Deterministic Evidence Level: ${input.evidenceLevel}
Window: ${input.firstReportAt} to ${input.latestReportAt}

Reports:
${evidenceLines}

Return a concise, objective triage summary and 2-4 practical field verification steps.`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: {
            type: Type.STRING,
            description:
              'Objective 2-3 sentence synthesis of the clustered resident reports and any reported environmental patterns without claiming confirmed grid failure.',
          },
          recommendedActions: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '2-4 concrete verification or dispatch triage steps for utility staff.',
          },
        },
        required: ['summary', 'recommendedActions'],
      },
    },
  });

  const rawText = (response.text ?? '{}').trim();
  const parsed = JSON.parse(rawText) as {
    summary?: string;
    recommendedActions?: string[];
  };

  return {
    summary:
      parsed.summary?.trim() ||
      `Cluster of ${input.complaintCount} resident reports in ${input.locality} awaiting field verification.`,
    recommendedActions: Array.isArray(parsed.recommendedActions)
      ? parsed.recommendedActions.slice(0, 5)
      : ['Verify spatial cluster overlap and dispatch a field technician for inspection.'],
    disclaimer:
      'AI-assisted summary of clustered resident reports. Does not independently confirm an electrical grid outage.',
  };
}
