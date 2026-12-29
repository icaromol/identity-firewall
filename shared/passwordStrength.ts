// How hard a passphrase is to guess, by zxcvbn-ts. The dictionaries are large,
// so they load only when a passphrase is being chosen. Runs in the page; the
// passphrase is not sent or stored by this.
import type { ZxcvbnFactory } from '@zxcvbn-ts/core';

export const STRENGTH_LABELS = ['Very weak', 'Weak', 'Fair', 'Good', 'Strong'] as const;
// Longer input costs much time and adds nothing to the estimate.
const MAX_SCORED = 100;

let loading: Promise<ZxcvbnFactory> | undefined;

async function load(): Promise<ZxcvbnFactory> {
  const [{ ZxcvbnFactory }, common, en, ptBr] = await Promise.all([
    import('@zxcvbn-ts/core'),
    import('@zxcvbn-ts/language-common'),
    import('@zxcvbn-ts/language-en'),
    import('@zxcvbn-ts/language-pt-br'),
  ]);
  return new ZxcvbnFactory({
    dictionary: { ...common.dictionary, ...en.dictionary, ...ptBr.dictionary },
    graphs: common.adjacencyGraphs,
  });
}

/** 0 (very weak) to 4 (strong). */
export async function passphraseScore(passphrase: string): Promise<number> {
  loading ??= load();
  return (await loading).check(passphrase.slice(0, MAX_SCORED)).score;
}
