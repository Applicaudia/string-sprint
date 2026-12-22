# TypeScript & Code Quality Guidelines

> **Provenance:** Migrated from the parent repo's `docs/typescript-guidelines.md` on 2026-12-22, adapted for fakepiano (Vite + React 19 + Zustand + Vitest PWA, bun, `@/*` path alias).

This document outlines coding standards and best practices for the Fake Piano codebase (React PWA).

## 1. The "No Magic Strings/Numbers" Rule

**Principle:** Do not scatter string literals or magic numbers throughout the codebase. "Random strings" (like `'playing'`, `'Concert Grand'`, `'C4'`) make refactoring difficult and prone to typos.

**Bad Practice: Using for state or phase**
```typescript
//  BAD: Magic strings
if (tuningSimPhase === 'playing') { ... }

//  BAD: Magic number
if (frequency > 440) { ... }  // What is 440? A4?

//  BAD: Hardcoded color
backgroundColor: '#FF0000'
```

**Good Practice:**
```typescript
//  GOOD: Type-annotated variable + string literal (from a centralized union type)
import type { TuningSimPhase } from '@/types';
const phase: TuningSimPhase = 'playing';
if (phase === 'playing') { ... }

//  GOOD: Named Constant
import { DEFAULT_A4 } from '@/types';
if (frequency > DEFAULT_A4) { ... }

//  GOOD: CSS Variable for color
backgroundColor: 'var(--color-destructive)'
```

Note: Don't mix up "strings for printing" like messages to users or developers (OK!), with strings for states or object keys (BAD!)

### 1a. Exception: Magic Numbers in Styles

**Principle:** The "no magic numbers" rule applies primarily to **business logic, audio state, and semantic constants**. For styling (CSS/inline styles), magic numbers are **acceptable** when a standardized design system constant doesn't exist.

**When to Use CSS Variables (REQUIRED):**

If a CSS variable exists, you MUST use it instead of a literal value:

```typescript
// GOOD: Use existing CSS variables
const style = {
  backgroundColor: 'var(--color-surface)',
  color: 'var(--color-text)',
  padding: '6px 12px',
};

// GOOD: Use spacing from design system (multiples of 4px — see index.css)
gap: 8,        // 2x spacing
padding: 12,   // 3x spacing
margin: 16,    // 4x spacing

// GOOD: Use existing design-system radius/spacing values
borderRadius: 6,
```

**Available CSS Variables (defined in `src/index.css`):**
- **Colors**: `--color-bg`, `--color-surface`, `--color-primary`, `--color-accent`, `--color-text`, `--color-text-dim`, `--color-destructive`
- **Spacing**: Multiples of 4px (4, 8, 12, 16, 20, 24)
- **Typography**: Font sizes inherit from the system scale

**When Magic Numbers Are OK:**

For style properties **without** CSS variables, literal values are acceptable:

```typescript
// OK: Component-specific sizes (no standard constants exist)
width: 280,
height: 120,
borderRadius: 6,

// OK: Shadow properties (no standard constants exist for all shadow levels)
boxShadow: '0 8px 16px rgba(0, 0, 0, 0.4)',

// OK: Animation timing values (style-related, not business logic)
transitionDuration: 150,

// OK: Component-specific layout
minHeight: 80,
```

**When to Extract to Constants:**

Only extract style values to constants if:

1. **Reused multiple times in the same file**
   ```typescript
   // GOOD: Used in 3+ places in this file
   const KEYBOARD_HEIGHT = 120;
   const styles = {
     keyboard: { height: KEYBOARD_HEIGHT },
     overlay: { height: KEYBOARD_HEIGHT },
     minimap: { height: KEYBOARD_HEIGHT },
   };
   ```

2. **Represents a semantic concept**
   ```typescript
   // GOOD: Semantic meaning
   const MIN_CENTS = -50;
   const MAX_CENTS = 50;
   const REF_A4 = 440;
   ```

**Bad Practice: Over-extraction**

Creating constants for every literal value in styles adds technical debt without benefit:

```typescript
// BAD: Creating constants for one-off values
const CARD_FONT_SIZE = 16;          // Used only once
const CARD_LINE_HEIGHT = 22;        // Used only once

const styles = {
  text: {
    fontSize: CARD_FONT_SIZE,       // Just use 16
    lineHeight: CARD_LINE_HEIGHT,   // Just use 22
  }
};
```

**Summary:**
- **Business logic & audio state**: NO magic strings/numbers - always use constants/enums
- **Styles with design system values**: Use CSS variables from `index.css` (and the 4px spacing system)
- **Styles without design system values**: Literal numbers are OK (font sizes, shadows, etc.)
- **Extract to constants**: Only if reused multiple times in same file OR has semantic meaning

## 2. Centralized Definitions (The "C++ Enum" Model)

Think of our type system like C++ headers. Define standard values **in one place** and refer to them everywhere.

### DRY Principle for Types

**Critical:** Never duplicate type definitions. Types should have a **single source of truth** in `src/types/`.

**Bad Practice - DRY Violation:**
```typescript
// In component file
interface PianoKey {
  midi: number;
  freq: number;
  isBlack: boolean;
}

// In another file — duplicated! Must be kept in sync manually.
interface PianoKey {
  midiNote: number;
  frequency: number;
  blackKey: boolean;
}
```

**Good Practice - Single Source of Truth:**
```typescript
// In src/types/index.ts — single definition
export interface PianoKey {
  midiNote: number;
  name: string;
  isBlack: boolean;
  fundamentalFreq: number;
  B: number;
  centsOffset: number;
}

// Import and reuse everywhere — no duplication
import type { PianoKey } from '@/types';

// Need a variant? Compose, don't duplicate:
export interface HighlightedPianoKey extends PianoKey {
  highlight?: boolean; // add only what's variant-specific
}
```

**Why this matters:**
- When adding a field (e.g., `inharmonicityB?: number`), you update it in ONE place (`src/types/`)
- All import paths keep working — no sync churn across components
- Type consistency enforced at compile-time across the whole app

### Locations for Definitions

*   **Universal Types & Enums:** Place in **`src/types/`**.
    *   **Usage:** MIDI constants, breakpoints, piano types, audio config, tuning simulation types.
    *   **Examples:** `PianoKey`, `ToneConfig`, `TuningSimPhase`, `PIANO_PROFILE_NAMES`, `MIDI_A0`.

*   **Component-Specific Types:** Place in **same file as component** or co-located.
    *   **Usage:** Props interfaces specific to a single component.
    *   **Example:** Component props, event handlers.

*   **Store Types:** Place in **`src/store/`**.
    *   **Usage:** Zustand store interfaces and state types.

### Base types, derived types

### Use base types & classes, and then derive classes from them

Don't put all information for all potential usages inside one type. Instead, put all common information inside base type. If you need note-specific or profile-specific data, put it in a derived type.

```typescript
// BAD:
const pianoTone = (state as any).tone;
if (pianoTone.numPartials) { ... }  // Not all tones are partial-based

// GOOD - use specific type! Better yet if can be done without casting.
const toneConfig: ToneConfig = {
  frequency: 440,
  B: 1.0,
  centsOffset: 0,
  numPartials: 10,
  sustainDuration: 2.0,
};
```

## Prefer readability

### Prefer map & filter over complex loops

Don't:
```typescript
// BAD: Complex for loop with side effects
const result = [];
for (const key in Object.keys(pianoKeys)) {
  if (pianoKeys[key].isBlack === false) {
    result.push({ ...pianoKeys[key], highlight: false });
  }
}
```

Do:
```typescript
// GOOD: Clear, functional approach
const unhighlightedWhiteKeys = Object.values(pianoKeys)
  .filter(k => !k.isBlack)
  .map(k => ({ ...k, highlight: false }));
```

## 3. Path Aliases

Always use the configured path alias. Never use deep relative paths (e.g., `../../../components`).

*   **`@/*`**: For all app code.
    *   Maps to: `src/*`
    *   **Examples:**
      - `@/types` → `src/types/index.ts`
      - `@/components/VirtualKeyboard` → `src/components/VirtualKeyboard.tsx`
      - `@/store/pianoStore` → `src/store/pianoStore.ts`
      - `@/audio/audioEngine` → `src/audio/audioEngine.ts`

### Examples

```typescript
// GOOD: Using path alias
import { PianoKey } from '@/types';
import { usePianoStore } from '@/store/pianoStore';
import VirtualKeyboard from '@/components/VirtualKeyboard';

// BAD: Deep relative paths
import { PianoKey } from '../../../types';
```

## 4. Type Safety & Imports

*   **No Inline Imports**: Do NOT use inline `import()` statements within type definitions. They are difficult to read and maintain. Always use standard top-level `import` statements.

**Bad Practice:**
```typescript
// BAD: Inline import
tones?: Map<number, import('@/types').ToneConfig>;
```

**Good Practice:**
```typescript
// GOOD: Standard top-level import
import type { ToneConfig } from '@/types';

tones?: Map<number, ToneConfig>;
```

*   **No `any`**: Avoid `any` unless absolutely necessary (e.g., at the Web Audio API / vendor boundary). Use `unknown` or specific types.
*   **Strict Null Checks**: Handle `null` and `undefined` explicitly.
*   **No Type Assertions in Logic**: Prefer type guards and type narrowing over `as Type` assertions.
*   **No lazy loading of `.ts`/`.tsx` in production code.** Import modules with static top-level `import`/`require`, never deferred (`require()` inside a function body, `await import()` at call time). Lazy loading hides import-graph problems, breaks tree-shaking, and papers over a broken inclusion instead of fixing it. **Lazy loading IS permitted inside test code** (jest/vitest, `.test.ts`, `__tests__/`) where deferring an import keeps heavy/native modules out of the test graph — this is also the documented exception for the vendored `open_grand` `.mjs` dynamic imports in `src/vendor/grand/` (runtime payload boundary; see `docs/vibe-model/archive/grand-mode-learnings.md`).

## 5. Typing External Data Sources

**Principle:** External data (APIs, user input, persisted state) is untyped by default. Always apply explicit types to prevent runtime errors.

### User Input

**Bad Practice:**
```typescript
// BAD: Untyped user input
const freq = parseFloat(inputValue);
playTone(freq);  // Could be NaN or invalid
```

**Good Practice:**
```typescript
// GOOD: Validate and type user input
const freq = parseFloat(inputValue);
if (isNaN(freq) || freq < 20 || freq > 20000) {
  throw new Error('Invalid frequency');
}
playTone(freq);
```

### API Responses

**Bad Practice:**
```typescript
// BAD: Untyped fetch response
const response = await fetch('/api/profiles');
const data = await response.json();  // Type: any
console.log(data.profileId);  // No validation
```

**Good Practice:**
```typescript
// GOOD: Define API response type
interface ProfilesApiResponse {
  profileId: string;
  bCoefficients: number[];
}

const response = await fetch('/api/profiles');
const data = await response.json() as ProfilesApiResponse;
console.log(data.profileId);  // Type-checked
```

### Key Rules

1.  **Never trust untyped external data** - Always apply an explicit type or interface.
2.  **Runtime Validation** - `as Type` does not validate data at runtime. You must still check for `undefined` optional fields, `NaN` numbers, or use a type guard for anything not under your control.
3.  **Use type assertions** - Cast with `as TypeName` to enforce schema matching during development, after guarding against invalid values.

## 6. Default Constants for Complex Types

**Principle:** For types with many fields (especially interfaces with 5+ properties), always provide a `DEFAULT_<TYPENAME>` constant. This makes creating new instances trivial and prevents initialization errors from missing fields.

**Why this matters:**
- **Consistency:** Ensures all instances start with the same baseline values.
- **Maintainability:** When adding new fields to a type, update the default constant once instead of hunting down every initialization.
- **Type Safety:** Prevents runtime errors from undefined fields in strict environments (e.g., persisting store state).

**Pattern:**
```typescript
// Define the interface
export interface ToneConfig {
  frequency: number;
  B: number;
  centsOffset: number;
  numPartials: number;
  sustainDuration: number;
}

// Provide a default constant
export const DEFAULT_TONE_CONFIG: ToneConfig = {
  frequency: 440,
  B: 1.0,
  centsOffset: 0,
  numPartials: 10,
  sustainDuration: 2.0,
};

// Usage: Easy initialization
const myTone: ToneConfig = {
  ...DEFAULT_TONE_CONFIG,
  frequency: 880,  // Override only what you need
};
```

**Bad Practice:**
```typescript
// BAD: Manual initialization prone to missing fields
const tone: ToneConfig = {
  frequency: 440,
  B: 1.0,
  centsOffset: 0,
  numPartials: 10,
  sustainDuration: 2.0,
  // Forgot a field later added to the type — or a new field misses an init site!
};
```

**Good Practice:**
```typescript
// GOOD: Use default constant and override only what you need
const tone: ToneConfig = {
  ...DEFAULT_TONE_CONFIG,
  frequency: 880,
};
```

**Rules:**
- Name the constant `DEFAULT_<TYPENAME>` (e.g., `DEFAULT_TONE_CONFIG`).
- Initialize all fields to `null` for optional fields or sensible defaults for required ones.
- Place the constant immediately after the type definition.
- Use this pattern for any interface with more than 5 fields.

## 7. Control Flow: Switch vs. If/Else

**Principle:** Prefer `switch` statements over complex `if/else` chains, especially for variables that represent a set of modes or types (e.g., `TuningSimPhase`, `PianoProfileName`).

**Why this matters:**
- **Exhaustiveness:** You can use a `default` case to handle unexpected values or ensure all possible paths are covered.
- **Maintainability:** As more types are added (e.g., a new tuning sim phase), a `switch` statement is easier to audit for missing logic than a series of `if/else if` blocks.
- **Clarity:** `switch` statements clearly signal that you are branching based on the value of a single variable.

**Bad Practice:**
```typescript
if (phase === 'idle') {
  // logic
} else if (phase === 'playing') {
  // logic
}
// If a new phase is added, this code silently fails or does nothing.
```

**Good Practice:**
```typescript
switch (phase) {
  case 'idle':
    // logic
    break;
  case 'playing':
    // logic
    break;
  case 'revealed':
    // logic
    break;
  default:
    // GOOD: Always handle the default case to catch unhandled paths
    console.error(`Unhandled phase: ${phase}`);
}
```

## 8. Null/Undefined Checks: Using `const` to Satisfy Linters

**Principle:** When a linter warns that a variable might be `null` or `undefined` even after a guard clause, extract it to a `const` to reset the type narrowing context. This is cleaner than using non-null assertions (`!`).

### The Problem

TypeScript's type narrowing sometimes "forgets" that you've checked a variable. This happens especially across function boundaries or in complex control flow.

**Bad Practice: Using non-null assertions (`!`)**
```typescript
// BAD: Non-null assertions hide potential bugs
if (!validateToneExists(activeTone, 'action')) return;

const midi = noteOnEvent.midi;
if (!validateNote(activeTone, midi, 'action')) {
  const newTone = cloneTone(activeTone!); // BAD: Using ! assertion
  addToneError(newTone, midi);
  return;
}
```

**Problem**: The `!` operator tells TS to "trust me, it's not null" — but if validation truly failed, this causes runtime crashes. It also silences legitimate warnings.

### The Solution: Extract to `const`

When you've validated a variable exists, extract it to a `const`. This resets TypeScript's type narrowing and satisfies linters without forcing assertions.

**GOOD: Extract to const, THEN check for null**
```typescript
// Step 1: Extract to const (still typed as ToneConfig | null)
const validConfig = toneConfig;

// Step 2: Check for null - NOW TypeScript narrows type
if (!validConfig) {
  return; // Exit early
}

// Step 3: Use the extracted const - TypeScript knows it's ToneConfig (not null)
const freq = validConfig.frequency;
playTone(freq, validConfig.B); // GOOD: No ! assertion needed

// Continue using validConfig - type narrowing is maintained
```

### When to Use This Pattern

- **Guard clauses**: Extract to `const` FIRST, then immediately check for `null`/`undefined`. The check itself narrows type.
- **Parameter validation**: Extract parameter to `const`, then check it. This is the only way to reset type narrowing across function boundaries.
- **Before long code blocks**: If you have multiple statements using the same variable, extract once at the top and check immediately.
- **Avoid calling validation helpers and expecting type narrowing**: Helper functions like `isValidToneConfig()` that return `boolean` don't narrow types (use type-predicate guards — see §9 — or extract to `const` and do explicit null checks).

## 9. Type Narrowing with Guards and Derived Variables

**Principle:** When a variable can have multiple types (union types), use type guards to check the actual type, then create a new variable with that specific type for all further operations. This is safer than repeatedly casting or using non-null assertions.

### The Pattern

1. **Check the type** using a type guard function or runtime check
2. **Create a new variable** with the narrowed type (type assertion)
3. **Use the new variable** for all subsequent operations

### Why This Matters

- **Type Safety:** TypeScript knows the exact type and can provide proper autocomplete and error checking
- **No Repeated Casts:** Instead of `as ToneConfig` everywhere, cast once and use consistently
- **Self-Documenting Code:** Variable names like `validConfig` clearly indicate the expected type
- **Easier Refactoring:** If the type changes, you only update the assertion in one place

### Real-World Example

**Bad Practice: Repeated type assertions**
```typescript
// BAD: Using `as` repeatedly throughout component
const frequency = (config as ToneConfig).frequency;

const B = (config as ToneConfig).B;

// ... later in your code ...
const cents = (config as ToneConfig).centsOffset;

// ... and again ...
const partials = (config as ToneConfig).numPartials;
```

**Good Practice: Type guard + derived variable**
```typescript
// GOOD: Check once, create derived variable, use everywhere

// 1. Type guard check
if (!config || !isValidToneConfig(config)) {
  logger.warn('Component rendered with invalid tone config');
  return null;
}

// 2. Create derived variable with known type
const toneConfig = config as ToneConfig;

// 3. Use the typed variable throughout - NO MORE CASTS NEEDED
const frequency = toneConfig.frequency;
const B = toneConfig.B;
const cents = toneConfig.centsOffset;
const partials = toneConfig.numPartials;
```

### Type Guard Functions

Always prefer using helper functions for type guards:

```typescript
// Type guard function - returns true if the value is a valid ToneConfig
export function isToneConfig(config: unknown): config is ToneConfig {
  return (
    typeof config === 'object' &&
    config !== null &&
    'frequency' in config &&
    'B' in config
  );
}

// Usage - TypeScript now knows `config` is `ToneConfig` inside the if
if (isToneConfig(config)) {
  // config is automatically narrowed to ToneConfig here
  playTone(config.frequency, config.B); // No cast needed!
}
```

## 10. React Hooks: Wrapper Component Pattern for Conditional Rendering

**Principle:** React Hooks must be called in the exact same order on every render. You cannot call hooks after an early return or inside conditional blocks. When a component needs to validate props/context before rendering, use a **wrapper component pattern** to satisfy the Rules of Hooks.

### The Solution: Wrapper + Inner Component

Split into two components:
1. **Wrapper component** (exported): Validates data and decides whether to render
2. **Inner component** (not exported): Contains all hooks and assumes data is valid

**GOOD: Wrapper validates, inner component uses hooks**

```typescript
// Step 1: Define props interface for validated data
interface PianoKeyboardProps {
  activeNotes: Map<number, ToneConfig>;  // Strongly typed - not nullable
  onNoteOn: (midi: number) => void;
  onNoteOff: (midi: number) => void;
}

// Step 2: Inner component receives validated props - uses hooks freely
function PianoKeyboardIntern({
  activeNotes,
  onNoteOn,
  onNoteOff,
}: PianoKeyboardProps) {
  const [keys, setKeys] = useState<PianoKey[]>([]);

  // GOOD: No early returns before hooks - component only renders when valid

  // GOOD: All hooks called unconditionally
  const keyboardKeys = useMemo(() => generatePianoKeys(), []);

  // ... rest of component logic

  return (
    <div className="keyboard-area">
      {/* ... component JSX */}
    </div>
  );
}

// Step 3: Wrapper component - validates and passes props to inner
export default function PianoKeyboard() {
  const activeTones = usePianoStore((s) => s.activeTones);

  // GOOD: Validate BEFORE rendering inner component
  if (!activeTones || activeTones.size === 0) {
    return <div className="keyboard-area empty" />;
  }

  // GOOD: Inner component only renders with valid data
  return (
    <PianoKeyboardIntern
      activeNotes={activeTones}
      onNoteOn={playTone}
      onNoteOff={stopTone}
    />
  );
}
```

### Naming Convention

- **Wrapper**: Use the public component name (e.g., `PianoKeyboard`)
- **Inner**: Suffix with `Intern` (e.g., `PianoKeyboardIntern`)
  - Alternative: Prefix with `_` (e.g., `_PianoKeyboard`) if not exported

## 11. Naming Conventions

*   **Types/Interfaces/Enums**: `PascalCase` (e.g., `ToneConfig`, `PianoKey`, `TuningSimPhase`).
*   **Components**: `PascalCase` (e.g., `VirtualKeyboard`, `ProfilePicker`, `CentsJogWheel`).
*   **Variables/Functions**: `camelCase` (e.g., `calculateFrequency`, `isValidToneConfig`, `playTone`).
*   **Constants**: `UPPER_CASE` (e.g., `MAX_PARTIALS`, `DEFAULT_A4`, `MIDI_A0`).

## 12. File Organization

### Type Definition Files

Place type definitions in appropriate locations:

*   **Shared types**: `src/types/`
    *   `index.ts` - All shared types and constants (MIDI constants, breakpoints, piano types, audio config)
    *   `midi.ts` - MIDI input types (note events, channel/velocity types)

*   **Audio types**: Co-locate with audio code
    *   `src/audio/` - Audio engine and related types

*   **Store types**: `src/store/`
    *   `pianoStore.ts` - Zustand store types and state

*   **Components**: `src/components/`
    *   Each component in its own file
    *   Component-specific types can be in the same file

### Example File Structure

```
src/
├── types/
│   ├── index.ts                 # All shared types and constants
│   └── midi.ts                  # MIDI input types
├── audio/
│   ├── audioEngine.ts           # Audio engine implementation
│   ├── grandEngine.ts           # open_grand physical engine wrapper
│   ├── engineRouter.ts          # Engine selection/handoff authority
│   ├── envelope.ts              # ADSR envelope
│   └── partialFreq.ts           # Partial frequency calculations
├── store/
│   └── pianoStore.ts            # Zustand store
├── hooks/
│   ├── useAudioEngine.ts        # Audio engine hook
│   └── useTuningSimulation.ts   # Tuning sim hook
├── model/
│   ├── pianoNotes.ts            # Piano note calculations
│   └── ...
├── tuning/
│   ├── stretchTargets.ts        # Stretch calculation
│   └── ...
├── bCoefficients/
│   ├── profiles.ts              # Piano profiles + B-coefficient data
│   └── ...
├── components/
│   ├── VirtualKeyboard.tsx
│   ├── ProfilePicker.tsx
│   └── ...
└── App.tsx                      # Main app component
```

## 13. Audio-Specific Guidelines

Fake Piano deals heavily with audio and frequencies. These have specific TypeScript patterns.

### Frequency Type Safety

Always use typed frequency values rather than raw numbers:

```typescript
// BAD: Untyped frequency
const freq = 440;

// GOOD: Named constant
import { DEFAULT_A4 } from '@/types';
const freq = DEFAULT_A4;

// GOOD: Frequency type
type FrequencyHz = number;  // Frequency in Hertz
const freq: FrequencyHz = 440;
```

### MIDI Note Representations

Use constants for MIDI notes rather than magic numbers:

```typescript
// BAD: Magic numbers for MIDI notes
if (midi >= 21 && midi <= 108) { ... }

// GOOD: Named constants
import { MIDI_A0, MIDI_C8 } from '@/types';
if (midi >= MIDI_A0 && midi <= MIDI_C8) { ... }
```

### Cents Type Safety

Cents values should always be bounded and typed:

```typescript
// GOOD: Properly typed cents with validation
type CentsOffset = number;  // Typically -50 to 50

function clampCents(cents: number): CentsOffset {
  return Math.max(-50, Math.min(50, cents));
}

// Usage
const adjustedCents: CentsOffset = clampCents(rawCents);
```

## 14. Testing Guidelines

### Test File Organization

*   **Unit tests**: Co-locate with the file they test, using `.test.ts` or `.spec.ts` suffix (run with Vitest)
*   **E2E tests**: `e2e/` (Playwright)

### Type Safety in Tests

Tests should also be type-safe. Avoid `any` in test code:

```typescript
// BAD: Untyped test data
const mockTone = { freq: 440 };

// GOOD: Properly typed mock
import type { ToneConfig } from '@/types';
const mockTone: ToneConfig = {
  frequency: 440,
  B: 1.0,
  centsOffset: 0,
  numPartials: 10,
  sustainDuration: 2.0,
};
```

## 15. Store (Zustand) Patterns

### Store Organization

Keep store logic organized and type-safe:

```typescript
// GOOD: Well-typed store with clear interfaces
interface PianoState {
  // State
  activeTones: Map<number, ToneConfig>;
  masterVolume: number;
  activeProfile: PianoProfileName;

  // Actions
  setMasterVolume: (volume: number) => void;
  setProfile: (profile: PianoProfileName) => void;
  playTone: (midi: number, config: ToneConfig) => void;
  stopTone: (midi: number) => void;
}

export const usePianoStore = create<PianoState>((set, get) => ({
  // Initialize state
  activeTones: new Map(),
  masterVolume: 0.5,
  activeProfile: PIANO_PROFILE_NAMES.CONCERT_GRAND,

  // Actions
  setMasterVolume: (volume) => set({ masterVolume: volume }),
  // ...
}));
```

## 16. Accessibility Labels on Interactive Components

**Principle:** Every interactive component (button, list item, clickable div, icon-only
control) MUST provide an accessible name. Fake Piano is a web-only PWA, so use the
native HTML accessibility attributes directly: `aria-label` for the accessible name and
`data-testid` for Playwright selectors. Do not rely on visual text alone for icon-only
controls.

### Pattern

- Controls with visible text (e.g., a Save button) derive their accessible name from the
  text content — `aria-label` is optional (override only, e.g., to add context).
- Icon-only button (no text child): `aria-label` is REQUIRED. Without it, a screen reader
  announces just "button".
- Prefer real `<button>` elements over clickable `<div>`s — the element type provides the
  role and keyboard behavior for free.
- Add `data-testid` for Playwright selectors on icon-only controls or any control tests
  need to target stably.

### Good Practice

```tsx
// Text button — name derives from visible text:
<button className="btn" onClick={handleSave}>Save</button>
// Icon-only — label required:
<button aria-label="Close" data-testid="close-btn" className="icon-btn" onClick={onClose}>
  <Icon name="close" />
</button>
```

### Bad Practice

```tsx
<div onClick={onClose}><Icon name="close" /></div> // no role, no name — screen reader silence
<button onClick={onClose}><Icon name="close" /></button> // no name — screen reader announces "button"
```

---

**Maintained by**: Fake Piano Development Team
**Last Updated**: December 22, 2026
**Adapted from**: StroboPro TypeScript Guidelines (parent repo `docs/typescript-guidelines.md`)
