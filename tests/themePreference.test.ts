import test from 'node:test';
import assert from 'node:assert/strict';
import {
  THEME_STORAGE_KEY,
  applyThemeToDocument,
  persistTheme,
  readStoredTheme,
  type StorageLike,
} from '../src/i18n/ThemeContext.tsx';

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>(Object.entries(initial));
  return {
    data,
    getItem: (key) => (data.has(key) ? data.get(key)! : null),
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

function createFakeDocument() {
  const classes = new Set<string>();
  const attrs = new Map<string, string>();
  const metaAttrs = new Map<string, string>();
  const style = { colorScheme: '' };
  return {
    classes,
    attrs,
    metaAttrs,
    style,
    doc: {
      documentElement: {
        classList: {
          toggle: (token: string, force?: boolean) => {
            const shouldAdd = force !== undefined ? force : !classes.has(token);
            if (shouldAdd) classes.add(token);
            else classes.delete(token);
            return shouldAdd;
          },
        },
        style,
        setAttribute: (name: string, value: string) => {
          attrs.set(name, value);
        },
      },
      querySelector: (selector: string) => {
        if (selector === 'meta[name="theme-color"]') {
          return {
            setAttribute: (name: string, value: string) => {
              metaAttrs.set(name, value);
            },
          };
        }
        return null;
      },
    },
  };
}

test('readStoredTheme defaults to light when storage is empty, null, or invalid', () => {
  assert.equal(readStoredTheme(null), 'light');
  assert.equal(readStoredTheme(createMemoryStorage()), 'light');
  assert.equal(readStoredTheme(createMemoryStorage({ [THEME_STORAGE_KEY]: 'sepia' })), 'light');
  assert.equal(readStoredTheme(createMemoryStorage({ [THEME_STORAGE_KEY]: '' })), 'light');
  assert.equal(readStoredTheme(createMemoryStorage({ [THEME_STORAGE_KEY]: 'DARK' })), 'light');
});

test('readStoredTheme safely falls back to light when storage throws', () => {
  const throwingStorage: StorageLike = {
    getItem: () => {
      throw new Error('SecurityError');
    },
    setItem: () => {
      throw new Error('SecurityError');
    },
  };
  assert.equal(readStoredTheme(throwingStorage), 'light');
  assert.doesNotThrow(() => persistTheme('dark', throwingStorage));
});

test('persistTheme writes to THEME_STORAGE_KEY and round-trips through readStoredTheme', () => {
  const storage = createMemoryStorage();
  persistTheme('dark', storage);
  assert.equal(storage.data.get(THEME_STORAGE_KEY), 'dark');
  assert.equal(readStoredTheme(storage), 'dark');

  persistTheme('light', storage);
  assert.equal(storage.data.get(THEME_STORAGE_KEY), 'light');
  assert.equal(readStoredTheme(storage), 'light');
});

test('applyThemeToDocument toggles .dark class, data-theme, colorScheme, and theme-color meta', () => {
  const fake = createFakeDocument();

  applyThemeToDocument('dark', fake.doc);
  assert.equal(fake.classes.has('dark'), true);
  assert.equal(fake.attrs.get('data-theme'), 'dark');
  assert.equal(fake.style.colorScheme, 'dark');
  assert.equal(fake.metaAttrs.get('content'), '#0B1512');

  applyThemeToDocument('light', fake.doc);
  assert.equal(fake.classes.has('dark'), false);
  assert.equal(fake.attrs.get('data-theme'), 'light');
  assert.equal(fake.style.colorScheme, 'light');
  assert.equal(fake.metaAttrs.get('content'), '#093626');
});
