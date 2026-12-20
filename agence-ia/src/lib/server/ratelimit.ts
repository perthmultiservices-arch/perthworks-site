import "server-only";
import { kvDel, kvGet, kvIncr } from "./kv";

/**
 * Limite des essais de mot de passe : 5 échecs par adresse IP en 15 minutes,
 * puis blocage jusqu'à la fin de la fenêtre. Une connexion réussie remet à zéro.
 */
export const LOGIN_MAX_FAILS = 5;
export const LOGIN_WINDOW_SECONDS = 15 * 60;

const failKey = (ip: string) => `agence:login:fail:${ip}`;

export async function loginLocked(ip: string): Promise<boolean> {
  return Number((await kvGet<number>(failKey(ip))) ?? 0) >= LOGIN_MAX_FAILS;
}

/** Note un échec ; renvoie le nombre d'essais restants (0 = bloqué). */
export async function loginFailed(ip: string): Promise<number> {
  const n = await kvIncr(failKey(ip), LOGIN_WINDOW_SECONDS);
  return Math.max(0, LOGIN_MAX_FAILS - n);
}

export async function loginSucceeded(ip: string): Promise<void> {
  await kvDel(failKey(ip));
}
