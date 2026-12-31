const SITE = 'https://www.singaporepools.com.sg';
const ARCHIVE = `${SITE}/DataFileArchive/Lottery/Output`;

export const TOP_DRAWS_URL = `${ARCHIVE}/toto_result_top_draws_en.html`;
export const DRAW_LIST_URL = `${ARCHIVE}/toto_result_draw_list_en.html`;

export function singleDrawUrl(draw: number): string {
  const sppl = Buffer.from(`DrawNumber=${draw}`).toString('base64');
  return `${SITE}/en/product/sr/Pages/toto_results.aspx?sppl=${sppl}`;
}

export type Fetcher = (url: string) => Promise<string>;

/** The site rejects requests that do not look like they come from a browser. */
const USER_AGENT =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36';
const TIMEOUT_MS = 30_000;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function makeFetcher(
  opts: { delayMs?: number; retries?: number; fetchImpl?: typeof fetch } = {},
): Fetcher {
  const { delayMs = 1000, retries = 3, fetchImpl = fetch } = opts;
  let lastStart = -Infinity;

  async function request(url: string): Promise<string> {
    const wait = lastStart + delayMs - Date.now();
    if (wait > 0) await sleep(wait);
    lastStart = Date.now();
    const response = await fetchImpl(url, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.text();
  }

  return async (url) => {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await request(url);
      } catch (error) {
        if (attempt >= retries) {
          const reason = error instanceof Error ? error.message : String(error);
          throw new Error(`Could not fetch ${url}: ${reason}`, { cause: error });
        }
        await sleep(delayMs * 2 ** (attempt + 1));
      }
    }
  };
}
