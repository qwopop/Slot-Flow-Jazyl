interface Pending {
  text: string;
}

/**
 * Drop the optimistic copies of visitor messages the server now has: one copy per stored message.
 * Pure on purpose: React may run a state updater twice (always in development), so it must not modify its inputs.
 */
export function dropEchoed<T extends Pending>(pending: T[], echoedTexts: string[]): T[] {
  const left = [...echoedTexts];
  return pending.filter((p) => {
    const i = left.indexOf(p.text);
    if (i < 0) return true;
    left.splice(i, 1);
    return false;
  });
}
