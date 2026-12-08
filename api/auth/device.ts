import type { VercelRequest, VercelResponse } from "@vercel/node";
import { randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import {
  applyCors,
  ensureSchema,
  getSql,
  parseJsonBody,
  sanitizeState,
  signToken,
  verifyToken,
} from "../_lib/db.js";

// 32 human-friendly characters (excludes ambiguous 0/O and 1/I)
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 6;
const CODE_TTL_SEC = 300;
const CODE_RE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/;

let deviceSchemaReady = false;

async function ensureDeviceSchema(sql: ReturnType<typeof getSql>) {
  await ensureSchema(sql);
  if (deviceSchemaReady) return;
  await sql`
    CREATE TABLE IF NOT EXISTS device_login_codes (
      code TEXT PRIMARY KEY,
      poll_token TEXT NOT NULL,
      user_id TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      expires_at TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `;
  deviceSchemaReady = true;
}

function generateDeviceCode(): string {
  let out = "";
  for (let i = 0; i < CODE_LENGTH; i++) {
    out += CODE_ALPHABET[randomInt(0, CODE_ALPHABET.length)];
  }
  return out;
}

function normalizeDeviceCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw.replace(/[\s·\-_]+/g, "").toUpperCase();
  return CODE_RE.test(cleaned) ? cleaned : null;
}

function singleQueryParam(raw: string | string[] | undefined): string | null {
  if (typeof raw === "string") return raw.trim() || null;
  if (Array.isArray(raw) && typeof raw[0] === "string") return raw[0].trim() || null;
  return null;
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (applyCors(req, res)) return;
  res.setHeader("Cache-Control", "no-store");

  try {
    const sql = getSql();
    await ensureDeviceSchema(sql);

    if (req.method === "POST") {
      // Opportunistically clean expired codes to keep the table compact.
      await sql`DELETE FROM device_login_codes WHERE expires_at <= NOW()`;

      const pollToken = randomBytes(24).toString("base64url");
      let createdCode: string | null = null;

      for (let attempt = 0; attempt < 6; attempt++) {
        const candidate = generateDeviceCode();
        const inserted = await sql`
          INSERT INTO device_login_codes (code, poll_token, status, expires_at)
          VALUES (${candidate}, ${pollToken}, 'pending', NOW() + INTERVAL '5 minutes')
          ON CONFLICT (code) DO NOTHING
          RETURNING code
        `;
        if (inserted.length > 0) {
          createdCode = String(inserted[0].code);
          break;
        }
      }

      if (!createdCode) {
        return res.status(503).json({ error: "No se pudo generar un código. Intenta nuevamente." });
      }

      return res.status(201).json({
        code: createdCode,
        pollToken,
        expiresInSec: CODE_TTL_SEC,
      });
    }

    if (req.method === "GET") {
      const code = normalizeDeviceCode(singleQueryParam(req.query.code));
      const token = singleQueryParam(req.query.token);

      if (!code || !token || token.length < 16 || token.length > 128) {
        return res.status(400).json({ error: "Parámetros de vinculación inválidos." });
      }

      const rows = await sql`
        SELECT code, poll_token, user_id, status, (expires_at <= NOW()) AS expired
        FROM device_login_codes
        WHERE code = ${code}
        LIMIT 1
      `;

      const row = rows[0];
      if (!row) {
        return res.status(200).json({ status: "expired" });
      }

      if (!safeEqual(token, String(row.poll_token))) {
        return res.status(403).json({ error: "Token de consulta inválido." });
      }

      if (row.expired) {
        await sql`DELETE FROM device_login_codes WHERE code = ${code}`;
        return res.status(200).json({ status: "expired" });
      }

      if (row.status !== "approved" || !row.user_id) {
        return res.status(200).json({ status: "pending" });
      }

      // Atomically consume the approved code so it can only be redeemed once.
      const consumed = await sql`
        DELETE FROM device_login_codes
        WHERE code = ${code}
          AND status = 'approved'
          AND expires_at > NOW()
        RETURNING user_id
      `;

      if (consumed.length === 0 || !consumed[0].user_id) {
        return res.status(200).json({ status: "expired" });
      }

      const username = String(consumed[0].user_id);
      const accountRows = await sql`
        SELECT username, state, updated_at
        FROM pelisstream_accounts
        WHERE username = ${username}
        LIMIT 1
      `;
      const account = accountRows[0];
      if (!account) {
        return res.status(404).json({ error: "La cuenta vinculada ya no existe." });
      }

      const sessionToken = signToken(username);
      return res.status(200).json({
        status: "approved",
        token: sessionToken,
        username,
        user: { id: username, username },
        state: sanitizeState(account.state),
        updatedAt: Number(account.updated_at) || Date.now(),
      });
    }

    if (req.method === "PUT") {
      const username = verifyToken(req.headers.authorization);
      if (!username) {
        return res.status(401).json({ error: "Debes iniciar sesión para autorizar un televisor." });
      }

      const body = parseJsonBody(req);
      const code = normalizeDeviceCode(body.code);
      if (!code) {
        return res.status(400).json({ error: "Ingresa un código válido de 6 caracteres." });
      }

      const accountRows = await sql`
        SELECT username
        FROM pelisstream_accounts
        WHERE username = ${username}
        LIMIT 1
      `;
      if (accountRows.length === 0) {
        return res.status(404).json({ error: "Cuenta no encontrada." });
      }

      const updated = await sql`
        UPDATE device_login_codes
        SET user_id = ${username}, status = 'approved'
        WHERE code = ${code}
          AND status = 'pending'
          AND expires_at > NOW()
        RETURNING code
      `;

      if (updated.length > 0) {
        return res.status(200).json({ ok: true, code });
      }

      // Differentiate missing, expired, or already-used codes for clear feedback.
      const existing = await sql`
        SELECT status, (expires_at <= NOW()) AS expired
        FROM device_login_codes
        WHERE code = ${code}
        LIMIT 1
      `;
      const row = existing[0];
      if (!row) {
        return res.status(404).json({
          error: "Código no encontrado. Verifica los 6 caracteres en tu TV.",
        });
      }
      if (row.expired) {
        await sql`DELETE FROM device_login_codes WHERE code = ${code}`;
        return res.status(410).json({
          error: "El código expiró. Genera uno nuevo en tu TV.",
        });
      }
      return res.status(409).json({
        error: "Este código ya fue autorizado.",
      });
    }

    return res.status(405).json({ error: "Método no permitido" });
  } catch (err) {
    if (err instanceof Error && err.message === "DATABASE_URL_MISSING") {
      return res.status(503).json({ error: "Base de datos no configurada en el servidor." });
    }
    if (err instanceof Error && err.message === "AUTH_SECRET_MISSING") {
      return res.status(503).json({ error: "Secreto de autenticación no configurado en el servidor." });
    }
    console.error("[auth/device]", err);
    return res.status(500).json({ error: "Error interno en la vinculación de dispositivo." });
  }
}
