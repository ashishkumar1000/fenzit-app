/**
 * useTechnicians — persistence and small store edges:
 *
 *  - malformed or non-array persisted JSON never crashes boot; it falls back
 *    to an empty list (and an empty removed-id set);
 *  - removed-id storage with malformed/non-array JSON does not filter a
 *    valid roster;
 *  - updating one row's invite SMS status leaves other rows untouched and
 *    ignores an unknown id;
 *  - removing an unknown id is a no-op;
 *  - the hook's `clear` and `refresh` actions update the shared store.
 */
import type ReactTestRenderer from "react-test-renderer";
import React from "react";
import { act, create } from "react-test-renderer";
import type { ProfileTechnician } from "../../services";
import {
  clearTechnicians,
  hydrateTechnicianRoster,
  setTechnicianSmsStatus,
  useTechnicians,
} from "./useTechnicians";
import type { Technician } from "./types";

const KEY = "fenzit.technicians";
const REMOVED_KEY = "fenzit.removedTechnicianIds";

function rosterRow(id: string, phone: string): ProfileTechnician {
  return {
    id,
    name: `Tech ${id}`,
    countryCode: "+91",
    phoneNumber: phone,
    status: "active",
    skills: [],
    skillIds: [],
    createdAt: "2026-09-18T09:00:00Z",
  };
}

/**
 * Boots a fresh copy of the module against a fresh MMKV fake with the given
 * persisted values, then mounts a probe inside the same module registry.
 */
function bootWith(raw?: string, removedRaw?: string) {
  let snapshot!: {
    mod: typeof import("./useTechnicians");
    read: () => Technician[];
    hydrate: (rows: ProfileTechnician[]) => void;
    unmount: () => void;
  };
  jest.isolateModules(() => {
    const st = require("../../services/storage").storage as {
      set: (key: string, value: string) => void;
    };
    if (raw !== undefined) st.set(KEY, raw);
    if (removedRaw !== undefined) st.set(REMOVED_KEY, removedRaw);

    const ReactLib = require("react") as typeof import("react");
    const rendererLib =
      require("react-test-renderer") as typeof import("react-test-renderer");
    const mod =
      require("./useTechnicians") as typeof import("./useTechnicians");

    let captured: Technician[] = [];
    function Probe() {
      captured = mod.useTechnicians().technicians;
      return null;
    }
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    rendererLib.act(() => {
      renderer = rendererLib.create(ReactLib.createElement(Probe));
    });

    snapshot = {
      mod,
      read: () => captured,
      hydrate: (rows) => {
        rendererLib.act(() => mod.hydrateTechnicianRoster(rows));
      },
      unmount: () => {
        rendererLib.act(() => renderer.unmount());
      },
    };
  });
  return snapshot;
}

afterEach(() => {
  jest.restoreAllMocks();
});

describe("loading persisted state", () => {
  it.each(["not json", "123", "{}"])(
    "falls back to an empty list when stored technicians is %s",
    (raw) => {
      const snap = bootWith(raw, "");
      try {
        expect(snap.read()).toEqual([]);
      } finally {
        snap.unmount();
      }
    }
  );

  it.each(["broken", "123", "{}"])(
    "treats malformed removed-id storage (%s) as no tombstones",
    (raw) => {
      const snap = bootWith(JSON.stringify([]), raw);
      try {
        snap.hydrate([
          rosterRow("u-1", "9876500000"),
          rosterRow("u-2", "9876500001"),
        ]);
        expect(snap.read().map((t) => t.id)).toEqual(["u-1", "u-2"]);
      } finally {
        snap.unmount();
      }
    }
  );

  it("loads a valid persisted array and a valid removed-id array", () => {
    const snap = bootWith(
      JSON.stringify([
        {
          id: "u-keep",
          name: "Kept",
          countryCode: "+91",
          phone: "9876500000",
          status: "active",
          invitedAt: "2026-09-18T09:00:00Z",
          skillIds: [],
        },
        {
          id: "u-gone",
          name: "Gone",
          countryCode: "+91",
          phone: "9876500001",
          status: "active",
          invitedAt: "2026-09-18T09:00:00Z",
          skillIds: [],
        },
      ]),
      JSON.stringify(["id:u-gone"])
    );
    try {
      expect(snap.read().map((t) => t.id)).toEqual(["u-keep", "u-gone"]);
      snap.hydrate([
        rosterRow("u-gone", "9876500001"),
        rosterRow("u-new", "9876500002"),
      ]);
      // Tombstone loaded from storage filters the removed id from the roster.
      expect(snap.read().map((t) => t.id)).toEqual(["u-new"]);
    } finally {
      snap.unmount();
    }
  });
});

describe("store action edges", () => {
  it("updates one technician's SMS status and ignores an unknown id", () => {
    clearTechnicians();
    act(() => {
      hydrateTechnicianRoster([
        rosterRow("u-1", "9876500000"),
        rosterRow("u-2", "9876500001"),
      ]);
    });

    let list: Technician[] = [];
    function Probe() {
      list = useTechnicians().technicians;
      return null;
    }
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    act(() => {
      renderer = create(<Probe />);
    });
    try {
      act(() => {
        setTechnicianSmsStatus("u-1", "failed");
      });
      expect(list.find((t) => t.id === "u-1")?.smsStatus).toBe("failed");
      expect(list.find((t) => t.id === "u-2")?.smsStatus).toBeUndefined();

      act(() => {
        setTechnicianSmsStatus("missing", "sent");
      });
      expect(list.some((t) => t.id === "missing")).toBe(false);
      expect(list.find((t) => t.id === "u-1")?.smsStatus).toBe("failed");
    } finally {
      act(() => {
        renderer.unmount();
      });
    }
  });

  it("removing an unknown id leaves the store unchanged and same-reference", () => {
    clearTechnicians();
    act(() => {
      hydrateTechnicianRoster([rosterRow("u-1", "9876500000")]);
    });
    let hook!: ReturnType<typeof useTechnicians>;
    function Probe() {
      hook = useTechnicians();
      return null;
    }
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    act(() => {
      renderer = create(<Probe />);
    });
    try {
      const previous = hook.technicians;
      act(() => {
        hook.remove("no-such-id");
      });
      expect(hook.technicians).toBe(previous);
      expect(hook.technicians.map((t) => t.id)).toEqual(["u-1"]);
    } finally {
      act(() => {
        renderer.unmount();
      });
    }
  });

  it("refresh replaces the list raw and clear empties it", () => {
    clearTechnicians();
    let hook!: ReturnType<typeof useTechnicians>;
    function Probe() {
      hook = useTechnicians();
      return null;
    }
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    act(() => {
      renderer = create(<Probe />);
    });
    try {
      const replacement: Technician[] = [
        {
          id: "local-1",
          name: "Local One",
          countryCode: "+91",
          phone: "9000000000",
          status: "active",
          invitedAt: "2026-09-18T09:00:00Z",
          skillIds: [],
        },
      ];
      act(() => {
        hook.refresh(replacement);
      });
      expect(hook.technicians).toBe(replacement);
      expect(hook.hasTechnicians).toBe(true);

      act(() => {
        hook.clear();
      });
      expect(hook.technicians).toEqual([]);
      expect(hook.hasTechnicians).toBe(false);
    } finally {
      act(() => {
        renderer.unmount();
      });
    }
  });
});
