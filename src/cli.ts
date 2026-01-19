import { keepAlive } from "./keepAlive.js";

interface CliParsedOptions {
  url?: string;
  key?: string;
  rpcName?: string;
  timeoutMs?: number;
  json: boolean;
  verbose: boolean;
}

type CliCommand = "ping" | "show-sql" | "doctor" | "help";

interface CliParseResult {
  command: CliCommand;
  options: CliParsedOptions;
  error?: string;
}

function printUsage(): void {
  // No secrets are ever printed here.
  console.log(`Usage: supabase-keepalive [command] [options]

Commands:
  ping             Send a single keepalive ping (default)
  show-sql         Print the SQL needed to create the keepalive RPC
  doctor           Check that the RPC exists and can be called
  help             Show this help message

Environment variables (for ping/doctor):
  SUPABASE_URL     Supabase project URL (e.g. https://xyz.supabase.co)
  SUPABASE_KEY     Supabase API key (anon or service_role)

Options (for ping/doctor):
  -u, --url        Supabase URL (overrides SUPABASE_URL)
  -k, --key        Supabase API key (overrides SUPABASE_KEY)
      --rpc-name   RPC function name (default: keepalive_ping)
      --timeout    Timeout in milliseconds (default: 5000)
      --json       Output JSON only (no human-friendly text)
      --verbose    Verbose output
  -h, --help       Show this help message

Options (for show-sql):
      --rpc-name   RPC function name to use in the SQL (default: keepalive_ping)
`);
}

function parseArgs(argv: string[]): CliParseResult {
  const options: CliParsedOptions = {
    json: false,
    verbose: false,
  };

  if (argv.includes("--help") || argv.includes("-h")) {
    return { command: "help", options };
  }

  let command: CliCommand = "ping";
  const args = [...argv];

  if (args[0] === "help") {
    return { command: "help", options };
  }

  if (args[0] === "doctor") {
    command = "doctor";
    args.shift();
  } else if (args[0] === "show-sql") {
    command = "show-sql";
    args.shift();
  } else if (args[0] === "ping") {
    command = "ping";
    args.shift();
  }

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];

    switch (arg) {
      case "-u":
      case "--url": {
        const value = args[i + 1];
        if (!value) {
          return {
            command,
            options,
            error: "Missing value for --url",
          };
        }
        options.url = value;
        i += 1;
        break;
      }
      case "-k":
      case "--key": {
        const value = args[i + 1];
        if (!value) {
          return {
            command,
            options,
            error: "Missing value for --key",
          };
        }
        options.key = value;
        i += 1;
        break;
      }
      case "--rpc-name": {
        const value = args[i + 1];
        if (!value) {
          return {
            command,
            options,
            error: "Missing value for --rpc-name",
          };
        }
        options.rpcName = value;
        i += 1;
        break;
      }
      case "--timeout": {
        const value = args[i + 1];
        if (!value) {
          return {
            command,
            options,
            error: "Missing value for --timeout",
          };
        }
        const parsed = Number.parseInt(value, 10);
        if (Number.isNaN(parsed) || parsed <= 0) {
          return {
            command,
            options,
            error: "Invalid value for --timeout (must be a positive integer)",
          };
        }
        options.timeoutMs = parsed;
        i += 1;
        break;
      }
      case "--json": {
        options.json = true;
        break;
      }
      case "--verbose": {
        options.verbose = true;
        break;
      }
      default: {
        return {
          command,
          options,
          error: `Unknown argument: ${arg}`,
        };
      }
    }
  }

  return { command, options };
}

function isMissingRpc(rpcName: string, status: number, error?: string): boolean {
  if (status === 404) {
    return true;
  }

  if (!error) {
    return false;
  }

  const lower = error.toLowerCase();
  const rpcLower = rpcName.toLowerCase();

  return (
    lower.includes(rpcLower)
    && lower.includes("function")
    && (lower.includes("does not exist")
      || lower.includes("doesn't exist")
      || lower.includes("not exist")
      || lower.includes("not found"))
  );
}

function printRpcMissingHelp(rpcName: string): void {
  console.error("");
  console.error(
    `It looks like the RPC function "${rpcName}" does not exist on this Supabase project.`,
  );
  console.error("You need to create it once using the following SQL snippet:\n");
  console.error(
    `create or replace function ${rpcName}()
returns void
language plpgsql
security definer
as $$
begin
  perform 1;
end;
$$;
`,
  );
  console.error("You can apply this via the Supabase SQL editor or via your migrations.");
  console.error(
    "Alternatively, run: supabase-keepalive show-sql --rpc-name " + rpcName,
  );
}

function printSql(rpcName: string): void {
  console.log(
    `-- SQL to create the ${rpcName} keepalive function in Supabase

create or replace function ${rpcName}()
returns void
language plpgsql
security definer
as $$
begin
  perform 1;
end;
$$;

-- How to apply this:
-- 1) In the Supabase dashboard, go to SQL -> New query, paste this snippet and run it once.
-- 2) Or add it to one of your Supabase migrations and apply it via the CLI / CI.
`,
  );
}

async function main(): Promise<void> {
  const { command, options, error } = parseArgs(process.argv.slice(2));

  if (command === "help") {
    printUsage();
    return;
  }

  if (error) {
    console.error(error);
    printUsage();
    process.exitCode = 1;
    return;
  }

  const rpcName = options.rpcName ?? "keepalive_ping";

  if (command === "show-sql") {
    printSql(rpcName);
    return;
  }

  const supabaseUrl = options.url ?? process.env.SUPABASE_URL;
  const apiKey = options.key ?? process.env.SUPABASE_KEY;
  const timeoutMs = options.timeoutMs ?? 5000;

  if (!supabaseUrl || !apiKey) {
    console.error(
      "SUPABASE_URL and SUPABASE_KEY must be set (via env or --url/--key).",
    );
    process.exitCode = 1;
    return;
  }

  if (options.verbose && !options.json) {
    const label = command === "doctor" ? "doctor" : "ping";
    console.log(`Running supabase-keepalive ${label}...\n`);
  }

  const result = await keepAlive({
    supabaseUrl,
    apiKey,
    rpcName,
    timeoutMs,
  });

  if (command === "doctor") {
    if (options.json) {
      console.log(
        JSON.stringify(
          {
            ok: result.ok,
            status: result.status,
            durationMs: result.durationMs,
            error: result.error ?? null,
            rpcName,
          },
          null,
          2,
        ),
      );
    } else if (result.ok) {
      console.log(
        `Doctor check OK: RPC "${rpcName}" responded (status: ${result.status}, duration: ${result.durationMs}ms).`,
      );
    } else {
      const missing = isMissingRpc(rpcName, result.status, result.error);
      console.error(
        `Doctor check failed (status: ${result.status}, duration: ${result.durationMs}ms).`,
      );
      if (result.error) {
        console.error(result.error);
      }
      if (missing) {
        printRpcMissingHelp(rpcName);
      }
    }

    if (!result.ok) {
      process.exitCode = 1;
    }
    return;
  }

  // Default: ping
  if (options.json) {
    console.log(
      JSON.stringify(
        {
          ok: result.ok,
          status: result.status,
          durationMs: result.durationMs,
          error: result.error ?? null,
          rpcName,
        },
        null,
        2,
      ),
    );
  } else if (result.ok) {
    console.log(
      `Keepalive succeeded (status: ${result.status}, duration: ${result.durationMs}ms)`,
    );
  } else {
    const missing = isMissingRpc(rpcName, result.status, result.error);
    console.error(
      `Keepalive failed (status: ${result.status}, duration: ${result.durationMs}ms)`,
    );
    if (result.error) {
      console.error(result.error);
    }
    if (missing) {
      printRpcMissingHelp(rpcName);
    }
  }

  if (!result.ok) {
    process.exitCode = 1;
  }
}

void main();
