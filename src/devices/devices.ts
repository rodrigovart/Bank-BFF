import { createHash, randomBytes, randomInt } from "node:crypto";

export type Device = { id: string; name: string; pairedAt: string; lastUsedAt: string };

/** O que o login precisa guardar. Nenhum método devolve código ou chave já emitidos: só o resumo deles é guardado. */
export type Devices = {
  /** Abre um pareamento e devolve o código. O anterior, se havia, deixa de valer. */
  openPairing(): Promise<string>;
  /** O mesmo, a pedido de um aparelho. `null` se ele foi cancelado enquanto pedia. */
  openPairingFrom(token: string): Promise<string | null>;
  /** Troca o código pela chave de um aparelho novo, ou `null` se ele estiver errado, vencido ou usado. */
  pair(code: string, name: string): Promise<string | null>;
  /** Diz se a chave é de um aparelho pareado, e registra o uso. */
  authenticate(token: string): Promise<boolean>;
  list(): Promise<Device[]>;
  /** Cancela a chave na hora, e o código aberto junto: pode ter sido esse aparelho que o pediu. Diz se o aparelho existia. */
  remove(id: string): Promise<boolean>;
};

export const PAIRING_MINUTES = 10;
export const IDLE_DAYS = 90;

/** Sem 0, 1, I, L, O e U, que se confundem ao digitar. */
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ";
/**
 * Quase 59 bits: mesmo com um milhão de tentativas por segundo, a chance de acertar em 10 minutos é de 1 em 800 milhões.
 * Por isso não há limite de erros, que deixaria qualquer um gastar as tentativas e impedir o pareamento.
 */
const CODE_LENGTH = 12;

export const newCode = () =>
  Array.from({ length: CODE_LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");

export const showCode = (code: string) => code.match(/.{4}/g)?.join("-") ?? code;

/** Aceita o código como a pessoa digita: minúsculas, espaços e com ou sem o traço. */
export const readCode = (typed: string) => typed.replace(/[\s-]/g, "").toUpperCase();

export const newToken = () => randomBytes(32).toString("base64url");
export const isToken = (text: string) => /^[\w-]{43}$/.test(text);

/** A chave tem 256 bits, e o código dura minutos: um resumo rápido basta para os dois. */
export const digest = (secret: string) => createHash("sha256").update(secret).digest();
