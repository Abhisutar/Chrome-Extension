import { useEffect, useState } from 'react';
import { useSettings } from '@/hooks/useSettings';
import { useTheme } from '@/hooks/useTheme';
import { sendToBackground } from '@/shared/messages';
import { getPersonalization, savePersonalization } from '@/shared/storage';
import type { PersonalizationData, Provider, ReplyStyle } from '@/shared/types';
import { ALL_REPLY_STYLES, DEFAULT_MODELS, DEFAULT_PERSONALIZATION } from '@/shared/types';

const PROVIDERS: { id: Provider; label: string; needsKey: boolean }[] = [
  { id: 'openai', label: 'OpenAI', needsKey: true },
  { id: 'anthropic', label: 'Anthropic', needsKey: true },
  { id: 'gemini', label: 'Google Gemini', needsKey: true },
  { id: 'ollama', label: 'Ollama (local)', needsKey: false },
];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl bg-white p-5 shadow-sm dark:bg-slate-800">
      <h2 className="mb-4 text-sm font-bold">{title}</h2>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
        {label}
      </span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-slate-400">{hint}</span>}
    </label>
  );
}

const inputCls =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-600 dark:bg-slate-700';

/** Comma-separated list editor for interests / ignored topics / phrases. */
function ListField({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  value: string[];
  onChange: (items: string[]) => void;
}) {
  const [text, setText] = useState(value.join(', '));
  useEffect(() => setText(value.join(', ')), [value]);
  return (
    <Field label={label} hint={hint}>
      <input
        className={inputCls}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() =>
          onChange(
            text
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean),
          )
        }
      />
    </Field>
  );
}

export function App() {
  const { settings, loaded, update } = useSettings();
  const [personalization, setPersonalization] = useState<PersonalizationData>(DEFAULT_PERSONALIZATION);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [keyStatus, setKeyStatus] = useState<Record<Provider, boolean> | null>(null);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  useTheme(settings.theme);

  useEffect(() => {
    void getPersonalization().then(setPersonalization);
    void sendToBackground({ type: 'GET_API_KEY_STATUS' }).then((res) => {
      if (res.ok) setKeyStatus(res.data);
    });
  }, []);

  const updatePersonalization = (patch: Partial<PersonalizationData>) => {
    setPersonalization((prev) => {
      const next = { ...prev, ...patch };
      void savePersonalization(next);
      return next;
    });
  };

  const saveKey = async () => {
    const res = await sendToBackground({
      type: 'SET_API_KEY',
      provider: settings.provider,
      key: apiKeyInput,
    });
    if (res.ok) {
      setApiKeyInput('');
      const status = await sendToBackground({ type: 'GET_API_KEY_STATUS' });
      if (status.ok) setKeyStatus(status.data);
    }
  };

  const runTest = async () => {
    setTesting(true);
    setTestResult(null);
    const res = await sendToBackground({ type: 'TEST_PROVIDER' });
    setTestResult(res.ok ? `✅ ${res.data}` : `❌ ${res.error}`);
    setTesting(false);
  };

  if (!loaded) return <p className="p-6 text-sm text-slate-400">Loading…</p>;

  const providerMeta = PROVIDERS.find((p) => p.id === settings.provider)!;

  return (
    <div className="mx-auto max-w-2xl space-y-4 p-6">
      <header className="flex items-center gap-2">
        <span className="text-2xl">🤖</span>
        <div>
          <h1 className="text-lg font-bold">X AI Copilot — Settings</h1>
          <p className="text-xs text-slate-400">
            Everything is stored locally in your browser. API keys never leave the background
            worker.
          </p>
        </div>
      </header>

      <Section title="AI Provider">
        <div className="grid grid-cols-2 gap-4">
          <Field label="Provider">
            <select
              className={inputCls}
              value={settings.provider}
              onChange={(e) => {
                const provider = e.target.value as Provider;
                update({ provider, model: DEFAULT_MODELS[provider][0] });
                setTestResult(null);
              }}
            >
              {PROVIDERS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Model" hint="Pick a suggested model or type any model id.">
            <input
              className={inputCls}
              list="model-suggestions"
              value={settings.model}
              onChange={(e) => update({ model: e.target.value })}
            />
            <datalist id="model-suggestions">
              {DEFAULT_MODELS[settings.provider].map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
          </Field>
        </div>

        {providerMeta.needsKey && (
          <Field
            label={`${providerMeta.label} API key ${keyStatus?.[settings.provider] ? '(saved ✓)' : '(not set)'}`}
            hint="Stored AES-GCM encrypted in local extension storage and used only by the background worker."
          >
            <div className="flex gap-2">
              <input
                className={inputCls}
                type="password"
                placeholder={keyStatus?.[settings.provider] ? '•••••••• (enter to replace)' : 'sk-…'}
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
              />
              <button
                className="shrink-0 rounded-lg bg-brand-500 px-4 py-1.5 text-xs font-semibold text-white hover:bg-brand-600 disabled:opacity-50"
                disabled={!apiKeyInput.trim()}
                onClick={() => void saveKey()}
              >
                Save key
              </button>
            </div>
          </Field>
        )}

        {settings.provider === 'ollama' && (
          <Field label="Ollama base URL">
            <input
              className={inputCls}
              value={settings.ollamaBaseUrl}
              onChange={(e) => update({ ollamaBaseUrl: e.target.value })}
            />
          </Field>
        )}

        <div className="flex items-center gap-3">
          <button
            className="rounded-lg bg-slate-200 px-4 py-1.5 text-xs font-semibold hover:bg-slate-300 disabled:opacity-50 dark:bg-slate-700 dark:hover:bg-slate-600"
            disabled={testing}
            onClick={() => void runTest()}
          >
            {testing ? 'Testing…' : 'Test connection'}
          </button>
          {testResult && <span className="text-[11px]">{testResult}</span>}
        </div>

        <Field label={`Temperature: ${settings.temperature.toFixed(1)}`}>
          <input
            type="range"
            min={0}
            max={1}
            step={0.1}
            className="w-full accent-brand-500"
            value={settings.temperature}
            onChange={(e) => update({ temperature: Number(e.target.value) })}
          />
        </Field>
      </Section>

      <Section title="Writing & Replies">
        <div className="grid grid-cols-2 gap-4">
          <Field label="Preferred reply style">
            <select
              className={inputCls}
              value={settings.preferredStyle}
              onChange={(e) => update({ preferredStyle: e.target.value as ReplyStyle })}
            >
              {ALL_REPLY_STYLES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Max reply length (characters)">
            <input
              type="number"
              min={40}
              max={280}
              className={inputCls}
              value={settings.maxReplyLength}
              onChange={(e) => update({ maxReplyLength: Number(e.target.value) || 240 })}
            />
          </Field>
        </div>
        <ListField
          label="Your phrases (comma separated)"
          hint="Snippets of your natural voice the AI can draw on when drafting replies."
          value={personalization.phrases}
          onChange={(phrases) => updatePersonalization({ phrases })}
        />
      </Section>

      <Section title="Topics & Filtering">
        <ListField
          label="Topics of interest"
          value={settings.interests}
          onChange={(interests) => update({ interests })}
        />
        <ListField
          label="Topics to ignore"
          hint="Tweets matching these are scored down and marked skip."
          value={settings.ignoredTopics}
          onChange={(ignoredTopics) => update({ ignoredTopics })}
        />
        <ListField
          label="Blocked creators (handles without @)"
          hint="Never analyzed, never recommended."
          value={personalization.blockedCreators}
          onChange={(blockedCreators) => updatePersonalization({ blockedCreators })}
        />
        <Field
          label={`Sensitive-topic warning threshold: ${settings.sensitiveThreshold}%`}
          hint="Suggestions on tweets above this confidence require explicit confirmation."
        >
          <input
            type="range"
            min={20}
            max={95}
            step={5}
            className="w-full accent-amber-500"
            value={settings.sensitiveThreshold}
            onChange={(e) => update({ sensitiveThreshold: Number(e.target.value) })}
          />
        </Field>
      </Section>

      <Section title="Usage & Appearance">
        <div className="grid grid-cols-2 gap-4">
          <Field label="Daily analysis limit" hint="Hard cap on AI analyses per day.">
            <input
              type="number"
              min={10}
              max={2000}
              className={inputCls}
              value={settings.dailyAnalysisLimit}
              onChange={(e) => update({ dailyAnalysisLimit: Number(e.target.value) || 200 })}
            />
          </Field>
          <Field label="Theme">
            <select
              className={inputCls}
              value={settings.theme}
              onChange={(e) => update({ theme: e.target.value as typeof settings.theme })}
            >
              <option value="system">System</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </Field>
        </div>
        <label className="flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            className="h-4 w-4 accent-brand-500"
            checked={settings.autoAnalyze}
            onChange={(e) => update({ autoAnalyze: e.target.checked })}
          />
          Automatically analyze tweets as they become visible (uses more API credits)
        </label>
      </Section>

      <p className="pb-4 text-center text-[11px] text-slate-400">
        Changes save automatically. The copilot never posts, likes or reposts on your behalf — it
        only suggests, and you act.
      </p>
    </div>
  );
}
