/**
 * AttendanceLeaveSection — the Attendance tab's Leave block
 * (SPEC-employee-app-visibility). The owner's Leave history switch hides the
 * past requests and the section head's history list, but never the apply door:
 * applying and reading history are separate components. With both off the
 * block renders nothing at all — absence, not a disabled row.
 */
import React from 'react';
import { Text } from 'react-native';
import { act, create } from 'react-test-renderer';
import { AttendanceLeaveSection } from './AttendanceLeaveSection';

jest.mock('../leave/LeaveHistorySection', () => {
  const React = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return {
    LeaveHistorySection: ({
      head,
      applyRow,
    }: {
      head: React.ReactNode;
      applyRow: React.ReactNode;
    }) =>
      React.createElement(
        React.Fragment,
        null,
        React.createElement(Text, null, 'HISTORY-LIST'),
        head,
        applyRow,
      ),
  };
});

function texts(root: ReturnType<typeof create>['root']): string[] {
  return root
    .findAll((n) => n.type === Text)
    .map((n) => (typeof n.props.children === 'string' ? n.props.children : ''))
    .filter(Boolean);
}

function renderSection(props: {
  applyable: boolean;
  showApplyRow?: boolean;
  historyVisible?: boolean;
}) {
  let renderer!: ReturnType<typeof create>;
  act(() => {
    renderer = create(
      <AttendanceLeaveSection onApply={jest.fn()} {...props} />,
    );
  });
  return renderer.root;
}

describe('AttendanceLeaveSection', () => {
  it('history on → the history list sits under the apply row', () => {
    const root = renderSection({ applyable: true });

    expect(texts(root)).toContain('HISTORY-LIST');
    expect(texts(root)).toContain('Leave');
    expect(texts(root)).toContain('Apply for leave');
  });

  it('history off → the past requests disappear, the apply door stays', () => {
    const root = renderSection({ applyable: true, historyVisible: false });

    expect(texts(root)).not.toContain('HISTORY-LIST');
    expect(texts(root)).toContain('Leave');
    expect(texts(root)).toContain('Apply for leave');
  });

  it('history off and no apply row → the block renders nothing', () => {
    const root = renderSection({
      applyable: false,
      historyVisible: false,
    });

    expect(texts(root)).toEqual([]);
  });

  it('history on and no apply row → only the history list', () => {
    const root = renderSection({
      applyable: true,
      showApplyRow: false,
      historyVisible: true,
    });

    expect(texts(root)).toContain('HISTORY-LIST');
    expect(texts(root)).not.toContain('Apply for leave');
  });
});
