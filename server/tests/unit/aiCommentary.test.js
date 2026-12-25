import { afterEach, expect, it, vi } from 'vitest';
import { applyDelivery, createScorecard, demoTeams } from '../../src/domain/cricketEngine.js';
import { createAi } from '../../src/services/aiService.js';
import { createJobProcessor } from '../../src/services/simulatorService.js';

const generateContent = vi.hoisted(() => vi.fn());
vi.mock('@google/genai', () => ({
  GoogleGenAI: class { models = { generateContent }; },
  ThinkingLevel: { LOW: 'LOW' },
}));

afterEach(() => vi.restoreAllMocks());

it('only enhances high-impact deliveries from the queue and still processes summaries', async () => {
  const commentary = vi.fn();
  const summary = vi.fn();
  const processJob = createJobProcessor(null, null, { enabled: true, commentary, summary });
  const innings = createScorecard(1, 1);
  innings.innings[0].legalBalls = 5;
  const early = createScorecard(1, 1);
  const ball = (score, delivery) => applyDelivery(score, demoTeams, delivery).ball;
  const routine = [ball(early, { runs: 0 }), ball(early, { runs: 1 }), ball(innings, { runs: 1, extraType: 'WD' }), ball(early, { runs: 4, extraType: 'LB' })];
  const highlights = [ball(early, { isWicket: true }), ball(early, { runs: 4 }), ball(early, { runs: 6 }), ball(innings, { runs: 0 })];
  for (const delivery of [...routine, ...highlights]) await processJob({ kind: 'ball', ball: delivery }, { active: true });
  expect(commentary.mock.calls).toEqual(highlights.map(delivery => [delivery]));
  const facts = { runs: 12 };
  await processJob({ kind: 'summary', facts }, { active: true });
  expect(summary).toHaveBeenCalledWith(facts);
});

it('backs off Gemini for the full daily quota retry delay', async () => {
  let now = 1_000_000;
  vi.spyOn(Date, 'now').mockImplementation(() => now);
  const warn = vi.fn();
  generateContent.mockReset().mockRejectedValueOnce(Object.assign(new Error(JSON.stringify({
    error: { details: [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '10800.5s' }] },
  })), { status: 429 })).mockResolvedValue({ text: 'ABUSIVE' });
  const ai = createAi({ GEMINI_API_KEY: 'test-key' }, { warn });

  expect(await ai.toxic('test')).toBe(false);
  now += 45_000;
  expect(await ai.toxic('test')).toBe(false);
  now += 10_755_499;
  expect(await ai.toxic('test')).toBe(false);
  expect(generateContent).toHaveBeenCalledTimes(1);
  expect(warn).toHaveBeenCalledTimes(1);
  now++;
  expect(await ai.toxic('test')).toBe(true);
  expect(generateContent).toHaveBeenCalledTimes(2);
});
