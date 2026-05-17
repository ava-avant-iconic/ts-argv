/**
 * @module ts-argv
 * Lightweight, type-safe CLI argument parser for TypeScript.
 *
 * @example
 * ```ts
 * import { defineArgs, parseArgs } from 'ts-argv';
 *
 * const spec = defineArgs({
 *   name: 'my-cli',
 *   description: 'A wonderful CLI tool',
 *   args: {
 *     input: { type: 'string', positional: true, description: 'Input file path' },
 *     output: { type: 'string', short: 'o', description: 'Output file path' },
 *     verbose: { type: 'boolean', short: 'v', default: false, description: 'Enable verbose output' },
 *     count: { type: 'number', default: 1, description: 'Number of times to run' },
 *   },
 * });
 *
 * const result = parseArgs(spec);
 * console.log(result.args.input, result.args.verbose);
 * ```
 */

// ─── Types ───────────────────────────────────────────────────────────────────

/** Supported primitive argument types. */
export type ArgType = 'string' | 'number' | 'boolean';

/** Resolved JS type for a given ArgType. */
export type ArgValue<T extends ArgType> = T extends 'string'
  ? string
  : T extends 'number'
  ? number
  : T extends 'boolean'
  ? boolean
  : never;

/** Configuration for a single CLI argument definition. */
export interface ArgDefinition<T extends ArgType = ArgType> {
  /** The value type for this argument. */
  type: T;
  /** Whether this is a positional (non-flag) argument. Positional args are required by default. */
  positional?: boolean;
  /** Short flag character (e.g. `v` for `-v`). */
  short?: string;
  /** Default value when the argument is not provided. */
  default?: ArgValue<T>;
  /** Whether the argument is required. Defaults to true if no default is set. */
  required?: boolean;
  /** Description shown in help output. */
  description?: string;
  /** For 'string' type: allow multiple values (collected into an array). */
  variadic?: boolean;
  /** Custom validation function. Should throw or return an error message on failure. */
  validate?: (value: ArgValue<T>) => string | void;
}

/** The full spec for a CLI program's arguments. */
export interface ArgSpec<T extends Record<string, ArgDefinition> = Record<string, ArgDefinition>> {
  /** Program name (used in help text). */
  name: string;
  /** Program description (used in help text). */
  description?: string;
  /** Version string (enables --version flag). */
  version?: string;
  /** Map of argument names to their definitions. */
  args: T;
}

/** The parsed result returned by `parseArgs`. */
export interface ParseResult<T extends Record<string, ArgDefinition> = Record<string, ArgDefinition>> {
  /** Parsed argument values, keyed by argument name. */
  args: { [K in keyof T]: ArgValue<T[K]['type']> | (T[K] extends { variadic: true } ? ArgValue<T[K]['type']>[] : ArgValue<T[K]['type']>) };
  /** Remaining unparsed arguments (after `--`). */
  rest: string[];
  /** Whether --help was requested. */
  helpRequested: boolean;
  /** Whether --version was requested. */
  versionRequested: boolean;
}

/** Error thrown when argument parsing fails. */
export class ParseError extends Error {
  /** The argument name that caused the error, if applicable. */
  public readonly argName?: string;

  constructor(message: string, argName?: string) {
    super(message);
    this.name = 'ParseError';
    this.argName = argName;
  }
}

// ─── Define & Parse ──────────────────────────────────────────────────────────

/**
 * Define a CLI argument specification with full type inference.
 *
 * @param spec - The argument specification object.
 * @returns The same spec, typed for use with `parseArgs`.
 *
 * @example
 * ```ts
 * const spec = defineArgs({
 *   name: 'greet',
 *   args: {
 *     name: { type: 'string', positional: true },
 *     loud: { type: 'boolean', short: 'l', default: false },
 *   },
 * });
 * ```
 */
export function defineArgs<T extends Record<string, ArgDefinition>>(spec: ArgSpec<T>): ArgSpec<T> {
  // Validate short flags are single characters and unique
  const seenShorts = new Map<string, string>();
  for (const [key, def] of Object.entries(spec.args)) {
    if (def.short !== undefined) {
      if (def.short.length !== 1) {
        throw new ParseError(`Short flag for '${key}' must be a single character, got '${def.short}'`, key);
      }
      const existing = seenShorts.get(def.short);
      if (existing) {
        throw new ParseError(`Duplicate short flag '-${def.short}' used by '${existing}' and '${key}'`, key);
      }
      seenShorts.set(def.short, key);
    }
  }
  return spec;
}

/**
 * Parse command-line arguments according to the given specification.
 *
 * @param spec - The argument specification (from `defineArgs`).
 * @param argv - The argument array to parse. Defaults to `process.argv.slice(2)`.
 * @returns The parsed result with argument values, rest args, and help/version flags.
 * @throws {ParseError} If a required argument is missing or a value is invalid.
 *
 * @example
 * ```ts
 * const result = parseArgs(spec, ['--verbose', 'input.txt']);
 * ```
 */
export function parseArgs<T extends Record<string, ArgDefinition>>(
  spec: ArgSpec<T>,
  argv: string[] = process.argv.slice(2),
): ParseResult<T> {
  const result = initializeDefaults(spec);
  const rest: string[] = [];
  let collectingRest = false;
  let positionalIndex = 0;
  const positionalNames = getPositionalNames(spec);

  // Build lookup maps
  const longToKey = new Map<string, string>();
  const shortToKey = new Map<string, string>();
  for (const [key, def] of Object.entries(spec.args)) {
    longToKey.set(key, key);
    if (def.short) {
      shortToKey.set(def.short, key);
    }
  }

  let i = 0;
  while (i < argv.length) {
    const token = argv[i];

    if (collectingRest) {
      rest.push(token);
      i++;
      continue;
    }

    // Bare -- means "everything after is rest"
    if (token === '--') {
      collectingRest = true;
      i++;
      continue;
    }

    // --help
    if (token === '--help' || token === '-h') {
      return { args: result, rest, helpRequested: true, versionRequested: false } as ParseResult<T>;
    }

    // --version
    if (token === '--version') {
      if (!spec.version) {
        throw new ParseError('--version flag used but no version specified in spec');
      }
      return { args: result, rest, helpRequested: false, versionRequested: true } as ParseResult<T>;
    }

    // Long flags: --key or --key=value
    if (token.startsWith('--')) {
      const afterDash = token.slice(2);
      const eqIdx = afterDash.indexOf('=');
      const key = eqIdx >= 0 ? afterDash.slice(0, eqIdx) : afterDash;
      const inlineValue = eqIdx >= 0 ? afterDash.slice(eqIdx + 1) : undefined;

      const argKey = longToKey.get(kebabToCamel(key)) ?? longToKey.get(key);
      if (!argKey) {
        throw new ParseError(`Unknown argument: --${key}`);
      }

      const def = spec.args[argKey] as ArgDefinition;
      i = consumeArg(argv, i, argKey, def, inlineValue, result);
      i++;
      continue;
    }

    // Short flags: -v or -abc (combined) or -o value
    if (token.startsWith('-') && token.length > 1) {
      const flag = token.slice(1);

      // Combined short flags like -abc (only valid for booleans)
      if (flag.length > 1) {
        for (let j = 0; j < flag.length; j++) {
          const ch = flag[j];
          const argKey = shortToKey.get(ch);
          if (!argKey) {
            throw new ParseError(`Unknown short flag: -${ch}`);
          }
          const def = spec.args[argKey] as ArgDefinition;
          if (def.type !== 'boolean') {
            throw new ParseError(`Short flag -${ch} (${argKey}) is not boolean; cannot combine with other flags`);
          }
          (result as Record<string, unknown>)[argKey] = true;
        }
        i++;
        continue;
      }

      // Single short flag
      const argKey = shortToKey.get(flag);
      if (!argKey) {
        throw new ParseError(`Unknown short flag: -${flag}`);
      }
      const def = spec.args[argKey] as ArgDefinition;
      i = consumeArg(argv, i, argKey, def, undefined, result);
      i++;
      continue;
    }

    // Positional argument
    if (positionalIndex < positionalNames.length) {
      const argKey = positionalNames[positionalIndex];
      const def = spec.args[argKey] as ArgDefinition;
      if (def.variadic) {
        // Collect all remaining tokens as variadic positional
        const values: string[] = [token];
        while (i + 1 < argv.length && !argv[i + 1].startsWith('-')) {
          i++;
          values.push(argv[i]);
        }
        (result as Record<string, unknown>)[argKey] = values.map(v => coerceValue(v, def.type, argKey));
        positionalIndex++;
        i++;
        continue;
      }
      (result as Record<string, unknown>)[argKey] = coerceValue(token, def.type, argKey);
      positionalIndex++;
      i++;
      continue;
    }

    // Unknown positional — collect as rest
    rest.push(token);
    i++;
  }

  // Validate required args
  validateRequired(spec, result);

  // Run custom validators
  runValidators(spec, result);

  return { args: result as ParseResult<T>['args'], rest, helpRequested: false, versionRequested: false };
}

// ─── Help Generation ─────────────────────────────────────────────────────────

/**
 * Generate a help text string from the argument specification.
 *
 * @param spec - The argument specification.
 * @returns A formatted help string.
 */
export function generateHelp<T extends Record<string, ArgDefinition>>(spec: ArgSpec<T>): string {
  const lines: string[] = [];

  // Usage line
  const positionalParts: string[] = [];
  const flagParts: string[] = [];
  for (const [key, def] of Object.entries(spec.args)) {
    if (def.positional) {
      positionalParts.push(def.required !== false && def.default === undefined ? `<${key}>` : `[${key}]`);
    } else {
      const shortFlag = def.short ? `-${def.short}, ` : '    ';
      const longFlag = `--${camelToKebab(key)}`;
      if (def.type === 'boolean') {
        flagParts.push(`  ${shortFlag}${longFlag}`);
      } else {
        const placeholder = def.type.toUpperCase();
        flagParts.push(`  ${shortFlag}${longFlag} <${placeholder}>`);
      }
    }
  }

  lines.push(`Usage: ${spec.name} [options]${positionalParts.length ? ' ' + positionalParts.join(' ') : ''}`);
  if (spec.description) {
    lines.push('');
    lines.push(spec.description);
  }
  lines.push('');

  if (positionalParts.length) {
    lines.push('Arguments:');
    for (const [key, def] of Object.entries(spec.args)) {
      if (!def.positional) continue;
      const desc = def.description ?? '';
      const typeInfo = def.type;
      const defaultInfo = def.default !== undefined ? ` (default: ${JSON.stringify(def.default)})` : '';
      lines.push(`  ${key.padEnd(20)} ${desc}${defaultInfo} [${typeInfo}]`);
    }
    lines.push('');
  }

  lines.push('Options:');
  lines.push('  -h, --help             Show this help message');
  if (spec.version) {
    lines.push('  --version              Show version number');
  }
  for (const [key, def] of Object.entries(spec.args)) {
    if (def.positional) continue;
    const shortFlag = def.short ? `-${def.short}, ` : '    ';
    const longFlag = `--${camelToKebab(key)}`;
    const typeHint = def.type === 'boolean' ? '' : ` <${def.type.toUpperCase()}>`;
    const flag = `${shortFlag}${longFlag}${typeHint}`;
    const desc = def.description ?? '';
    const defaultInfo = def.default !== undefined ? ` (default: ${JSON.stringify(def.default)})` : '';
    lines.push(`  ${flag.padEnd(23)} ${desc}${defaultInfo}`);
  }

  return lines.join('\n');
}

// ─── Internal Helpers ────────────────────────────────────────────────────────

function initializeDefaults<T extends Record<string, ArgDefinition>>(spec: ArgSpec<T>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, def] of Object.entries(spec.args)) {
    if (def.default !== undefined) {
      result[key] = def.default;
    } else if (def.type === 'boolean') {
      result[key] = false;
    }
  }
  return result;
}

function getPositionalNames<T extends Record<string, ArgDefinition>>(spec: ArgSpec<T>): string[] {
  return Object.entries(spec.args)
    .filter(([, def]) => def.positional)
    .sort(([, a], [, b]) => {
      // Required positionals first
      const aReq = a.required !== false && a.default === undefined;
      const bReq = b.required !== false && b.default === undefined;
      return (bReq ? 1 : 0) - (aReq ? 1 : 0);
    })
    .map(([key]) => key);
}

function consumeArg(
  argv: string[],
  i: number,
  argKey: string,
  def: ArgDefinition,
  inlineValue: string | undefined,
  result: Record<string, unknown>,
): number {
  if (def.type === 'boolean') {
    // Boolean flags can be negated with --no- prefix
    result[argKey] = true;
    return i;
  }

  // Value can be inline (--key=value) or next token
  let rawValue: string | undefined = inlineValue;
  if (rawValue === undefined) {
    if (i + 1 >= argv.length) {
      throw new ParseError(`Argument --${camelToKebab(argKey)} requires a value`, argKey);
    }
    rawValue = argv[i + 1];
    i++;
  }

  if (def.variadic && def.type === 'string') {
    const existing = (result[argKey] as string[]) ?? [];
    existing.push(rawValue);
    result[argKey] = existing;
    return i;
  }

  result[argKey] = coerceValue(rawValue, def.type, argKey);
  return i;
}

function coerceValue(rawValue: string, type: ArgType, argKey: string): string | number | boolean {
  switch (type) {
    case 'string':
      return rawValue;
    case 'number': {
      const num = Number(rawValue);
      if (isNaN(num)) {
        throw new ParseError(`Argument '${argKey}' expects a number, got '${rawValue}'`, argKey);
      }
      return num;
    }
    case 'boolean': {
      if (rawValue === 'true' || rawValue === '1') return true;
      if (rawValue === 'false' || rawValue === '0') return false;
      throw new ParseError(`Argument '${argKey}' expects a boolean, got '${rawValue}'`, argKey);
    }
  }
}

function validateRequired<T extends Record<string, ArgDefinition>>(
  spec: ArgSpec<T>,
  result: Record<string, unknown>,
): void {
  for (const [key, def] of Object.entries(spec.args)) {
    const isRequired = def.required !== false && def.default === undefined;
    if (isRequired && result[key] === undefined) {
      throw new ParseError(`Missing required argument: ${key}`, key);
    }
  }
}

function runValidators<T extends Record<string, ArgDefinition>>(
  spec: ArgSpec<T>,
  result: Record<string, unknown>,
): void {
  for (const [key, def] of Object.entries(spec.args)) {
    if (def.validate && result[key] !== undefined) {
      const error = def.validate(result[key] as never);
      if (error) {
        throw new ParseError(`Validation failed for '${key}': ${error}`, key);
      }
    }
  }
}

function kebabToCamel(str: string): string {
  return str.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
}

function camelToKebab(str: string): string {
  return str.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`);
}
