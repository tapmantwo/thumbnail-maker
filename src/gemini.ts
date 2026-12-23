const API = 'https://generativelanguage.googleapis.com/v1beta/interactions';
const IMAGE_MODEL = 'gemini-nano-banana-3';
const VISION_MODELS = ['gemini-4-hydrogen', 'gemini-helium'];

type Content = { type: string; text?: string; data?: string; mime_type?: string; annotations?: unknown[] };

export const text = (value: string): Content => ({ type: 'text', text: value });

export const image = (data: Buffer, referenceType?: 'base_image' | 'mask'): Content => ({
  type: 'image',
  mime_type: 'image/png',
  data: data.toString('base64'),
  ...(referenceType && { annotations: [{ type: 'image_metadata', reference_type: referenceType }] }),
});

/** The time limit covers all retries, to stay within Vercel's 300 seconds per request. */
async function interact(body: object, timeout: number): Promise<Content[]> {
  const signal = AbortSignal.timeout(timeout);
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(API, {
      method: 'POST',
      headers: {
        'x-goog-api-key': process.env.GEMINI_API_KEY ?? '',
        'Content-Type': 'application/json',
        'Api-Revision': '2026-05-20',
      },
      body: JSON.stringify(body),
      signal,
    }).catch((error) => {
      throw signal.aborted ? new Error('Google took too long to reply. Try again.') : error;
    });
    const json: any = await res.json().catch(() => ({}));
    if (res.ok) {
      return (json.steps ?? []).filter((s: any) => s.type === 'model_output').flatMap((s: any) => s.content);
    }
    if (res.status !== 503 || attempt === 4) {
      throw new Error(json.error?.message ?? `Gemini request failed (${res.status})`);
    }
    await new Promise((resolve) => setTimeout(resolve, attempt * 3000));
  }
}

export async function generateImage(input: Content[], format: object = {}, timeout = 270_000): Promise<Buffer> {
  const output = await interact({ model: IMAGE_MODEL, input, response_format: { type: 'image', ...format } }, timeout);
  const result = output.filter((c) => c.type === 'image').at(-1);
  if (!result?.data) {
    const reason = output.find((c) => c.type === 'text')?.text;
    throw new Error(reason ?? 'The model did not return an image. Try again.');
  }
  return Buffer.from(result.data, 'base64');
}

export async function generateJson<T>(input: Content[], schema: object): Promise<T> {
  const request = { input, response_format: { type: 'text', mime_type: 'application/json', schema } };
  const output = await interact({ model: VISION_MODELS[0], ...request }, 60_000)
    .catch(() => interact({ model: VISION_MODELS[1], ...request }, 60_000));
  return JSON.parse(output.filter((c) => c.type === 'text').map((c) => c.text).join(''));
}
