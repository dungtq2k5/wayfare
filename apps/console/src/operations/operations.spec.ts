import { describe, expect, it } from 'vitest';
import { operationHasUndo } from './undo';
import type { OperationAction } from './undo';

describe('operationHasUndo', () => {
  it("gives Undo to a category's deactivation only", () => {
    const others: OperationAction[] = [
      'pack.publish',
      'area.activation',
      'pronunciation.save',
      'pronunciation.delete',
      'correction.save',
      'correction.revert',
      'user.change',
      'role.save',
      'role.delete',
      'recovery.decide',
      'narration.again',
    ];
    expect(operationHasUndo('category.deactivate')).toBe(true);
    for (const action of others) expect(operationHasUndo(action), action).toBe(false);
  });
});
