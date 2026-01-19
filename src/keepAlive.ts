interface FetchResponseLike {
  ok: boolean;
  status: number;
  text(): Promise<string>;
}

type FetchLike = (input: string, init?: unknown) => Promise<FetchResponseLike>;

export interface KeepAliveOptions {
  supabaseUrl: string;
  apiKey: string;
  rpcName?: string;
  timeoutMs?: number;
  fetchImpl?: FetchLike;
  userAgent?: string;
}

export interface KeepAliveResult {
  ok: boolean;
  status: number;
  durationMs: number;
  error?: string;
}

export async function keepAlive(options: KeepAliveOptions): Promise<KeepAliveResult> {
  const {
    supabaseUrl,
    apiKey,
    rpcName = "keepalive_ping",
    timeoutMs = 5000,
    fetchImpl,
    userAgent,
  } = options;

  const start = Date.now();

  if (!supabaseUrl) {
    return {
      ok: false,
      status: 0,
      durationMs: Date.now() - start,
      error: "Missing required option: supabaseUrl",
    };
  }

  if (!apiKey) {
    return {
      ok: false,
      status: 0,
      durationMs: Date.now() - start,
      error: "Missing required option: apiKey",
    };
  }

  const baseUrl = supabaseUrl.replace(/\/+$/, "");
  const endpoint = `${baseUrl}/rest/v1/rpc/${encodeURIComponent(rpcName)}`;

  const fetchFn: FetchLike | undefined = fetchImpl
    ?? ((globalThis as unknown as { fetch?: FetchLike }).fetch);
  if (typeof fetchFn !== "function") {
    return {
      ok: false,
      status: 0,
      durationMs: Date.now() - start,
      error: "No fetch implementation available in this environment",
    };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchFn(endpoint, {
      method: "POST",
      headers: {
        apikey: apiKey,
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "X-Client-Info": userAgent ?? "supabase-keepalive-js/0.1.0",
      },
      body: "{}",
      signal: controller.signal,
    });

    const durationMs = Date.now() - start;

    if (!response.ok) {
      let errorText: string | undefined;
      try {
        errorText = await response.text();
      } catch {
        errorText = undefined;
      }

      const messageParts = [
        `Supabase keepalive RPC failed with status ${response.status}`,
      ];
      if (errorText) {
        messageParts.push(`response: ${errorText}`);
      }

      return {
        ok: false,
        status: response.status,
        durationMs,
        error: messageParts.join(" - "),
      };
    }

    return {
      ok: true,
      status: response.status,
      durationMs,
    };
  } catch (error) {
    const durationMs = Date.now() - start;

    if (error instanceof Error && error.name === "AbortError") {
      return {
        ok: false,
        status: 0,
        durationMs,
        error: `Request timed out after ${timeoutMs}ms`,
      };
    }

    return {
      ok: false,
      status: 0,
      durationMs,
      error: error instanceof Error ? error.message : String(error),
    };
  } finally {
    clearTimeout(timeoutId);
  }
}
