/**
 * The route guards must be WIRED, not merely available
 * (SPEC-employee-app-visibility). `ModuleGate.test.tsx` proves the component;
 * this pins the registration — every employee-app route in the technician
 * stack opens through its gate, and each gate names the right component.
 *
 * Rendering the real stack would drag in the map, camera and every screen's
 * native module, so the registration is read from the navigator's source: the
 * regression this catches is exactly "someone dropped a Gate wrapper".
 */
import { readFileSync } from "fs";
import { join } from "path";

const source = readFileSync(
  join(__dirname, "TechnicianRootNavigator.tsx"),
  "utf8"
);

/**
 * The same source with runs of whitespace collapsed. The formatter wraps JSX
 * attributes across lines, so a `name="X" component={Y}` assertion has to
 * ignore layout; the wiring is what this file proves.
 */
const flat = source.replace(/\s+/g, " ");

/** route name → the gate component registered for it → the component it guards. */
const GUARDED: Record<string, { gate: string; module: string }> = {
  LeaveApply: { gate: "LeaveApplyGate", module: "apply_leave" },
  AttendanceMyMonth: { gate: "MyMonthGate", module: "my_month" },
  MyPayslips: { gate: "MyPayslipsGate", module: "payslips" },
  MyPayslipDetail: { gate: "MyPayslipDetailGate", module: "payslips" },
  TechNewJob: { gate: "NewJobGate", module: "create_jobs" },
  SelectSkills: { gate: "SelectSkillsGate", module: "create_jobs" },
  SelectCustomers: { gate: "SelectCustomersGate", module: "create_jobs" },
  AddCustomer: { gate: "AddCustomerGate", module: "create_jobs" },
};

describe("the technician stack wires every guarded route", () => {
  it.each(Object.entries(GUARDED))("%s opens through %s", (route, { gate }) => {
    expect(flat).toContain(`name="${route}" component={${gate}}`);
  });

  it.each(Object.entries(GUARDED))(
    "%s is gated on its own component",
    (_route, { gate, module }) => {
      const start = source.indexOf(`function ${gate}(`);
      expect(start).toBeGreaterThan(-1);
      // The gate's body: from its declaration to the next top-level function.
      const next = source.indexOf("\nfunction ", start + 1);
      const body = source.slice(start, next === -1 ? undefined : next);
      expect(body).toContain(`<ModuleGate module="${module}">`);
    }
  );

  it("Your team stays open — approvals must arrive through notifications", () => {
    expect(flat).toContain('name="YourTeam" component={YourTeamScreen}');
  });
});
