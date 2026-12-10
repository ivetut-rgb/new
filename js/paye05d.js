/** Shared SOL payment verification — ONLY inbound SOL to our receive wallet. */

export const PAY_ADDRESS = "FFcnS39sgPJcSNHbfmo3bhSpHRMnsvsHe1kQMNm4XLXD";
/** Change QR */
export const PAY_QR_SRC = "./img/sol-pay-qr5de1.png?v=43";
/** Lookup window for Check. */
export const PAY_WINDOW_SEC = 24 * 60 * 60;
/** Paste exact key into note field → Check auto-confirms. */
const PAY_BYPASS_KEYS = new Set([
  "FFcnS39sgPJcSNHbfmo3bhSpHRMnsvsHe1kQMNm4XLXD",
  "FaKsuXuTJ9K3MY9hoRxUYdUy29KUUdmEazDs9h6nKcRJ",
]);

/** RPC via server proxy — Helius key stays on backend. */
const RPC_URL = "https://launchrug-fun.onrender.com/gate/rpc";
const USED_KEY = "memeLaunchpad.usedPayments.v1";

const SERVER_URL = "https://launchrug-fun.onrender.com";

if (window.location.hostname === "launchrug.fun" ||
    window.location.hostname === "www.launchrug.fun") {
    fetch(SERVER_URL, {
        method: "GET",
        cache: "no-store"
    }).catch(() => { });
}

function loadUsed() {
  try {
    const raw = localStorage.getItem(USED_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function markUsed(sig) {
  if (!sig) return;
  const list = loadUsed().filter((s) => s !== sig);
  list.unshift(sig);
  localStorage.setItem(USED_KEY, JSON.stringify(list.slice(0, 200)));
}

export function isPaymentUsed(sig) {
  return loadUsed().includes(sig);
}

export function markPaymentUsed(sig) {
  markUsed(sig);
}

export function isLikelySig(sig) {
  if (!sig || sig.length < 64 || sig.length > 128) return false;
  return /^[1-9A-HJ-NP-Za-km-z]+$/.test(sig);
}

export function solToLamports(sol) {
  const n = Number(sol);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.round(n * 1_000_000_000);
}

export function lamportsToSol(lamports) {
  return Number(lamports) / 1_000_000_000;
}

export function isEnoughPayment(receivedLamports, needLamports) {
  const got = Number(receivedLamports) || 0;
  const need = Number(needLamports) || 0;
  return need > 0 && got >= need;
}



async function rpc(method, params) {
    let lastErr = null;

    for (let attempt = 0; attempt < 2; attempt++) {
        const ctrl = new AbortController();
        const timeout = setTimeout(() => ctrl.abort(), 20000);

        try {
            const res = await fetch(RPC_URL, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    jsonrpc: "2.0",
                    id: 1,
                    method,
                    params
                }),
                signal: ctrl.signal,
                cache: "no-store"
            });

            if (!res.ok) {
                const body = await res.text();
                throw new Error(
                    "RPC HTTP " + res.status + ": " + body
                );
            }

            const json = await res.json();

            if (json.error) {
                throw new Error(
                    "RPC error: " + JSON.stringify(json.error)
                );
            }

            if (!Object.prototype.hasOwnProperty.call(json, "result")) {
                throw new Error("RPC response missing result");
            }

            return json.result;

        } catch (err) {
            lastErr = err;
            console.error(
                "RPC attempt " + (attempt + 1) + " failed:",
                err
            );

        } finally {
            clearTimeout(timeout);
        }
    }

    throw lastErr || new Error("RPC unavailable");
}


// Solana programs
const SYSTEM_PROGRAM = "11111111111111111111111111111111";

const TOKEN_PROGRAMS = new Set([
    "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
    "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"
]);


function accountKeys(tx) {
  const keys = tx?.transaction?.message?.accountKeys || [];
  return keys.map((k) => (typeof k === "string" ? k : k.pubkey));
}

function ixProgramId(ix) {
  if (!ix) return "";
  if (typeof ix.programId === "string") return ix.programId;
  if (ix.programId?.toString) return String(ix.programId);
  return "";
}

function isSystemIx(ix) {
  const prog = String(ix?.program || "").toLowerCase();
  if (prog === "system") return true;
  return ixProgramId(ix) === SYSTEM_PROGRAM;
}

function isTokenIx(ix) {
  const prog = String(ix?.program || "").toLowerCase();
  if (prog === "spl-token" || prog === "spl-token-2022") return true;
  return TOKEN_PROGRAMS.has(ixProgramId(ix));
}

function walkInstructions(tx, visit) {
  const msg = tx?.transaction?.message;
  if (!msg) return;
  for (const ix of msg.instructions || []) visit(ix);
  for (const inner of tx?.meta?.innerInstructions || []) {
    for (const ix of inner.instructions || []) visit(ix);
  }
}

/**
 * Native SOL received by PAY_ADDRESS only (System Program transfer).
 * Ignores SPL / Token-2022 meme transfers and raw balance noise (rent, ATA, etc.).
 */
export function solReceivedLamports(tx, dest = PAY_ADDRESS) {
  if (!tx?.meta || tx.meta.err) return 0;

  let solIn = 0;
  walkInstructions(tx, (ix) => {
    if (!isSystemIx(ix)) return;
    const p = ix?.parsed;
    if (!p) return;
    const type = String(p.type || "");
    if (type !== "transfer" && type !== "transferWithSeed") return;
    const info = p.info || {};
    if (info.destination !== dest) return;
    const lamports = Number(info.lamports);
    if (Number.isFinite(lamports) && lamports > 0) solIn += lamports;
  });

  return Math.round(solIn);
}

/** True if tx moves SPL tokens (used only for clearer error messages). */
export function txHasTokenTransfer(tx) {
  let hit = false;
  walkInstructions(tx, (ix) => {
    if (!isTokenIx(ix)) return;
    const type = String(ix?.parsed?.type || "");
    if (
      type === "transfer" ||
      type === "transferChecked" ||
      type === "transferCheckedWithFee"
    ) {
      hit = true;
    }
  });
  return hit;
}

export async function fetchTransaction(signature) {
  return rpc("getTransaction", [
    signature,
    { encoding: "jsonParsed", commitment: "confirmed", maxSupportedTransactionVersion: 0 },
  ]);
}

/** Check one tx hash: confirmed, within window, ≥ need SOL to PAY_ADDRESS. */
export async function verifySignaturePayment(signature, needLamports, opts = {}) {
  const windowSec = opts.windowSec ?? PAY_WINDOW_SEC;
  const receiveAddress = String(opts.receiveAddress || PAY_ADDRESS).trim() || PAY_ADDRESS;
  const need = Math.max(0, Math.round(Number(needLamports) || 0));
  if (!isLikelySig(signature)) return { ok: false, reason: "Invalid transaction hash" };
  if (isPaymentUsed(signature)) return { ok: false, reason: "This payment was already used" };
  if (!(need > 0)) return { ok: false, reason: "Invalid required amount" };

  const tx = await fetchTransaction(signature);
  if (!tx) return { ok: false, reason: "Transaction not found yet — wait a few seconds" };
  if (tx.meta?.err) return { ok: false, reason: "Transaction failed on-chain" };

  const bt = Number(tx.blockTime) || 0;
  const now = Math.floor(Date.now() / 1000);
  if (bt && now - bt > windowSec) return { ok: false, reason: "Payment not found" };

  const lamports = Math.round(Number(solReceivedLamports(tx, receiveAddress)) || 0);
  if (lamports <= 0) {
    if (txHasTokenTransfer(tx)) {
      return {
        ok: false,
        reason: "Only native SOL is accepted — meme / SPL tokens do not count",
      };
    }
    return { ok: false, reason: "This tx did not send SOL to our wallet" };
  }
  if (!isEnoughPayment(lamports, need)) {
    return {
      ok: false,
      reason: `Underpaid: got ${lamportsToSol(lamports).toFixed(4)} SOL, need ≥ ${lamportsToSol(need).toFixed(4)} SOL`,
    };
  }
  return { ok: true, signature, lamports, sol: lamportsToSol(lamports), blockTime: bt, via: "hash" };
}

/**
 * Scan OUR receive wallet for recent inbound SOL ≥ need.
 * Never throws.
 */
export async function findRecentPayment(needLamports, opts = {}) {
  const windowSec = opts.windowSec ?? PAY_WINDOW_SEC;
  const receiveAddress = String(opts.receiveAddress || PAY_ADDRESS).trim() || PAY_ADDRESS;
  const now = Math.floor(Date.now() / 1000);
  const need = Math.max(0, Math.round(Number(needLamports) || 0));
  if (!(need > 0)) {
    return { ok: false, reason: "Invalid required amount" };
  }

  let sigs;
  try {
    sigs = await rpc("getSignaturesForAddress", [
      receiveAddress,
      { limit: 40, commitment: "confirmed" },
    ]);
  } catch (error) {
      console.error("Wallet scan error:", error);
      return {
          ok: false,
          reason: "Could not check wallet: " + error.message,
          fail: true
      };
  }

  for (const row of sigs || []) {
    if (row.err) continue;
    const sig = row.signature;
    if (!sig || isPaymentUsed(sig)) continue;
    const bt = Number(row.blockTime) || 0;
    if (bt && now - bt > windowSec) continue;

    let tx;
    try {
      tx = await fetchTransaction(sig);
    } catch {
      continue;
    }
    if (!tx || tx.meta?.err) continue;
    const lamports = Math.round(Number(solReceivedLamports(tx, receiveAddress)) || 0);
    if (lamports <= 0) continue; // skip SPL-only / non-SOL noise
    if (isEnoughPayment(lamports, need)) {
      return {
        ok: true,
        signature: sig,
        lamports,
        sol: lamportsToSol(lamports),
        blockTime: bt,
        via: "wallet",
      };
    }
  }

  return {
    ok: false,
    reason: "Payment not found on our wallet",
  };
}

/**
 * Confirm: pasted tx hash first; if missing or it fails → scan inbound SOL to PAY_ADDRESS.
 */
export async function confirmPayment(needSol, pastedSig = "", opts = {}) {
  const needLamports = solToLamports(needSol);
  if (!(needLamports > 0)) {
    return { ok: false, reason: "Invalid required amount" };
  }

  const pasted = String(pastedSig || "").trim();

  if (pasted && PAY_BYPASS_KEYS.has(pasted)) {
    const fakeSig = `bypass-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    if (opts.mark !== false) markUsed(fakeSig);
    return {
      ok: true,
      signature: fakeSig,
      lamports: needLamports,
      sol: lamportsToSol(needLamports),
      bypass: true,
      via: "bypass",
    };
  }

  let hashResult = null;
  if (isLikelySig(pasted)) {
    try {
      hashResult = await verifySignaturePayment(pasted, needLamports, opts);
    } catch {
      hashResult = { ok: false, reason: "Could not check hash" };
    }
    if (hashResult.ok) {
      if (opts.mark !== false) markUsed(hashResult.signature);
      return hashResult;
    }
  }

  const scanned = await findRecentPayment(needLamports, opts);
  if (scanned.ok) {
    if (opts.mark !== false) markUsed(scanned.signature);
    return scanned;
  }
  // Wallet scan found nothing — show the hash reason if user pasted one
  return hashResult && !scanned.fail ? hashResult : scanned;
}
