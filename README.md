# ts-argv

> Lightweight, type-safe CLI argument parser for TypeScript

Zero-dependency CLI argument parser with full TypeScript type inference. Define your arguments, parse `process.argv`, and get fully typed results with help generation built in.

## Features

- 🎯 **Fully typed** — argument types are inferred at compile time
- 🏷️ **Positional args, flags, options** — all the CLI patterns you need
- ⚡ **Short & long flags** — `-v`, `--verbose`, combined `-abc`
- 📋 **Variadic params** — collect multiple values into arrays
- 🔗 **Kebab-case support** — `--output-file` maps to `outputFile`
- 📖 **Help generation** — auto-generated usage text from your spec
- ✅ **Custom validators** — validate values with your own functions
- 🛡️ **Strict parsing** — unknown flags throw, required args enforced
- 0️⃣ **Zero dependencies** — tiny footprint, no supply chain risk

## Install

```bash
npm install ts-argv
```

## Quick Start

```typescript
import { defineArgs, parseArgs } from 'ts-argv';

const spec = defineArgs({
  name: 'my-cli',
  description: 'A wonderful CLI tool',
  version: '1.0.0',
  args: {
    input: {
      type: 'string',
      positional: true,
      description: 'Input file path',
    },
    output: {
      type: 'string',
      short: 'o',
      description: 'Output file path',
    },
    verbose: {
      type: 'boolean',
      short: 'v',
      default: false,
      description: 'Enable verbose output',
    },
    count: {
      type: 'number',
      default: 1,
      description: 'Number of times to run',
    },
  },
});

const result = parseArgs(spec);

if (result.helpRequested) {
  console.log(generateHelp(spec));
  process.exit(0);
}

if (result.versionRequested) {
  console.log(spec.version);
  process.exit(0);
}

console.log(`Input: ${result.args.input}`);
console.log(`Output: ${result.args.output}`);
console.log(`Verbose: ${result.args.verbose}`);
console.log(`Count: ${result.args.count}`);
```

## API

### `defineArgs<T>(spec)`

Define a CLI argument specification. Returns the spec with full type inference.

```typescript
const spec = defineArgs({
  name: 'greet',
  args: {
    name: { type: 'string', positional: true },
    loud: { type: 'boolean', short: 'l', default: false },
  },
});
```

### `parseArgs<T>(spec, argv?)`

Parse arguments according to the spec. Defaults to `process.argv.slice(2)`.

```typescript
const result = parseArgs(spec, ['--loud', 'World']);
// result.args.name === 'World'
// result.args.loud === true
// result.helpRequested === false
// result.rest === []
```

**Returns:** `{ args, rest, helpRequested, versionRequested }`

### `generateHelp<T>(spec)`

Generate a formatted help string from the spec.

```typescript
console.log(generateHelp(spec));
```

### `ArgDefinition`

| Property | Type | Description |
|----------|------|-------------|
| `type` | `'string' \| 'number' \| 'boolean'` | Value type |
| `positional` | `boolean` | Positional (non-flag) argument |
| `short` | `string` | Single-character short flag |
| `default` | `ArgValue<T>` | Default value |
| `required` | `boolean` | Required (default: true if no default) |
| `description` | `string` | Help text description |
| `variadic` | `boolean` | Collect multiple values |
| `validate` | `(value) => string \| void` | Custom validator |

### `ParseError`

Thrown when parsing fails. Has `message` and optional `argName` property.

## Argument Patterns

### Boolean Flags

```typescript
verbose: { type: 'boolean', short: 'v', default: false }
```
```bash
my-cli --verbose     # true
my-cli -v            # true
my-cli               # false (default)
my-cli -abc          # combined short flags
```

### String / Number Options

```typescript
output: { type: 'string', short: 'o' }
count:  { type: 'number', default: 1 }
```
```bash
my-cli --output file.txt --count 5
my-cli -o file.txt
my-cli --output=file.txt
```

### Positional Arguments

```typescript
input: { type: 'string', positional: true }
files: { type: 'string', positional: true, variadic: true }
```
```bash
my-cli src/index.ts src/utils.ts src/main.ts
```

### Custom Validation

```typescript
port: {
  type: 'number',
  short: 'p',
  validate: (v) => v < 1 || v > 65535 ? 'Port must be 1–65535' : undefined,
}
```

## License

MIT © AVANT-ICONIC
