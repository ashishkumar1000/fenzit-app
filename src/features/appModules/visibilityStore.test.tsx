/**
 * visibilityStore — the app's one answer to "is this component on?"
 * (SPEC-employee-app-visibility). These cases pin the rules the rest of the
 * app relies on: a cold start renders the catalog defaults, the profile seed
 * wins once and only once, a foreground refresh replaces the map, a FAILED
 * refresh keeps the last one, and a 401 reset (including a response still in
 * flight) returns everyone to unknown.
 */
import React from 'react';
import type ReactTestRenderer from 'react-test-renderer';
import { act, create } from 'react-test-renderer';
import { AppState, Text } from 'react-native';
import { runAllResets } from '../../services/resetRegistry';
import {
  appModulesService,
  APP_MODULE_DEFAULT,
  APP_MODULE_KEYS,
  type AppModuleMap,
} from '../../services/resources/appModules';
import {
  isModuleVisibleNow,
  MODULES_REFRESH_MIN_GAP_MS,
  resetAppModulesStoreForTests,
  seedModulesFromProfile,
  useAppModules,
  useAppModulesLifecycle,
  useModuleVisible,
} from './visibilityStore';

jest.mock('../../services/resources/appModules', () => {
  const actual = jest.requireActual('../../services/resources/appModules');
  return {
    ...actual,
    appModulesService: { getMine: jest.fn() },
  };
});

const getMine = appModulesService.getMine as jest.Mock;

const map = (over: Partial<AppModuleMap> = {}): AppModuleMap => ({
  ...APP_MODULE_DEFAULT,
  ...over,
});

/** Renders the snapshot as text so a test can read it after each act(). */
function Harness() {
  useAppModulesLifecycle();
  const snapshot = useAppModules();
  const payslips = useModuleVisible('payslips');
  return (
    <Text>{`${snapshot.status}|${String(payslips)}|${String(
      snapshot.modules.create_jobs,
    )}`}</Text>
  );
}

function KeysProbe() {
  const snapshot = useAppModules();
  return <Text>{Object.keys(snapshot.modules).sort().join(',')}</Text>;
}

let onAppState: ((state: 'active' | 'background') => void) | null = null;
const mounted: ReactTestRenderer.ReactTestRenderer[] = [];

async function render(): Promise<ReactTestRenderer.ReactTestInstance> {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = create(<Harness />);
  });
  mounted.push(renderer);
  return renderer.root;
}

function text(root: ReactTestRenderer.ReactTestInstance): string {
  return root.findByType(Text).props.children as string;
}

beforeEach(() => {
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((
    type: string,
    handler: (state: 'active' | 'background') => void,
  ) => {
    if (type === 'change') onAppState = handler;
    return { remove: jest.fn() };
  }) as never);
});

afterEach(() => {
  for (const renderer of mounted.splice(0)) {
    act(() => {
      renderer.unmount();
    });
  }
  jest.restoreAllMocks();
  resetAppModulesStoreForTests();
  onAppState = null;
  getMine.mockReset();
});

describe('visibilityStore', () => {
  it('a cold start answers the catalog defaults, never a blank app', async () => {
    const root = await render();

    expect(text(root)).toBe('unknown|true|false');
    expect(isModuleVisibleNow('payslips')).toBe(true);
    expect(isModuleVisibleNow('create_jobs')).toBe(false);
  });

  it('the profile seed keeps known keys, defaults the rest and drops strays', () => {
    seedModulesFromProfile({
      appModules: { payslips: false, create_jobs: true, nonsense: true },
    });

    expect(isModuleVisibleNow('payslips')).toBe(false);
    expect(isModuleVisibleNow('create_jobs')).toBe(true);
    expect(isModuleVisibleNow('apply_leave')).toBe(true);
  });

  it('the seeded map holds exactly the catalog keys', async () => {
    seedModulesFromProfile({ appModules: { nonsense: true } });
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = create(<KeysProbe />);
    });
    mounted.push(renderer);

    expect(text(renderer.root)).toBe([...APP_MODULE_KEYS].sort().join(','));
  });

  it('a pre-visibility profile keeps canCreateJobs, and the mirror wins over it', () => {
    seedModulesFromProfile({ canCreateJobs: true });
    expect(isModuleVisibleNow('create_jobs')).toBe(true);

    resetAppModulesStoreForTests();
    seedModulesFromProfile({
      appModules: { create_jobs: false },
      canCreateJobs: true,
    });
    expect(isModuleVisibleNow('create_jobs')).toBe(false);
  });

  it('only the first seed counts — a stale profile refresh cannot undo it', () => {
    seedModulesFromProfile({ appModules: { payslips: false } });
    seedModulesFromProfile({ appModules: { payslips: true } });

    expect(isModuleVisibleNow('payslips')).toBe(false);
  });

  it('a null profile leaves the store unknown', async () => {
    const root = await render();
    seedModulesFromProfile(null);
    expect(text(root)).toBe('unknown|true|false');
  });

  it('a foreground refresh replaces the map, and the min-gap skips a second flip', async () => {
    const root = await render();
    let now = 1_000_000;
    jest.spyOn(Date, 'now').mockImplementation(() => now);

    let resolveGet!: (value: AppModuleMap) => void;
    getMine.mockImplementationOnce(
      () => new Promise<AppModuleMap>((resolve) => (resolveGet = resolve)),
    );

    act(() => {
      onAppState?.('active');
    });
    await act(async () => {
      resolveGet(map({ payslips: false, create_jobs: true }));
    });
    expect(text(root)).toBe('ready|false|true');
    expect(getMine).toHaveBeenCalledTimes(1);

    // Inside the gap: a flip back does not even ask.
    now += MODULES_REFRESH_MIN_GAP_MS - 1;
    act(() => {
      onAppState?.('active');
    });
    expect(getMine).toHaveBeenCalledTimes(1);

    // Past the gap: it asks again and adopts the new map.
    now += 2;
    getMine.mockResolvedValueOnce(map({ payslips: true }));
    act(() => {
      onAppState?.('active');
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(getMine).toHaveBeenCalledTimes(2);
    expect(text(root)).toBe('ready|true|false');
  });

  it('a failed refresh keeps the last snapshot — a read never hides a screen', async () => {
    const root = await render();
    act(() => {
      seedModulesFromProfile({ appModules: { payslips: false } });
    });
    expect(text(root)).toBe('ready|false|false');

    getMine.mockRejectedValueOnce(new Error('offline'));
    act(() => {
      onAppState?.('active');
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(text(root)).toBe('ready|false|false');
  });

  it('a 401 reset returns the store to unknown', async () => {
    const root = await render();
    act(() => {
      seedModulesFromProfile({ appModules: { payslips: false } });
    });

    act(() => {
      runAllResets();
    });

    expect(text(root)).toBe('unknown|true|false');
  });

  it('a response that started before the reset is dropped on arrival', async () => {
    const root = await render();
    let resolveGet!: (value: AppModuleMap) => void;
    getMine.mockImplementationOnce(
      () => new Promise<AppModuleMap>((resolve) => (resolveGet = resolve)),
    );

    act(() => {
      onAppState?.('active');
    });
    act(() => {
      runAllResets();
    });
    await act(async () => {
      resolveGet(map({ payslips: false }));
    });

    // The previous session's answer must not repaint the next person's tree.
    expect(text(root)).toBe('unknown|true|false');
  });
});
