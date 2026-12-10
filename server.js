
const express = require("express");

const app = express();
const PORT = process.env.PORT || 3000;
const HELIUS_API_KEY = process.env.HELIUS_API_KEY;

app.use(express.json({ limit: "100kb" }));

app.use((req, res, next) => {
    const origin = req.headers.origin || "";

    const allowedOrigins = new Set([
        "https://launchrug.fun",
        "https://www.launchrug.fun",
        "http://localhost:3000",
        "http://127.0.0.1:3000"
    ]);

    if (allowedOrigins.has(origin)) {
        res.setHeader("Access-Control-Allow-Origin", origin);
    }

    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");

    if (req.method === "OPTIONS") {
        return res.sendStatus(204);
    }

    next();
});

app.get("/", (req, res) => {
    res.json({
        status: "online",
        service: "Wallet RPC Server"
    });
});

// Allow requests from production website and localhost
app.use((req, res, next) => {
    const origin = req.headers.origin || "";

    const allowedOrigins = new Set([
        "https://launchrug.fun",
        "https://www.launchrug.fun",
        "http://localhost:3000",
        "http://127.0.0.1:3000"
    ]);

    if (allowedOrigins.has(origin)) {
        res.setHeader("Access-Control-Allow-Origin", origin);
    }

    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");

    if (req.method === "OPTIONS") {
        return res.sendStatus(204);
    }

    next();
});

app.post("/gate/rpc", async (req, res) => {
    try {
        if (!HELIUS_API_KEY) {
            return res.status(500).json({
                error: "HELIUS_API_KEY is missing"
            });
        }

        const { jsonrpc, id, method, params } = req.body || {};
        const ALLOWED_METHODS = new Set([
            "getTransaction",
            "getSignaturesForAddress"
        ]);

        if (
            jsonrpc !== "2.0" ||
            !ALLOWED_METHODS.has(method) ||
            !Array.isArray(params)
        ) {
            return res.status(400).json({
                error: "Invalid RPC request"
            });
        }

        const url = new URL(
            "https://mainnet.helius-rpc.com/"
        );

        url.searchParams.set("api-key", HELIUS_API_KEY);

        const response = await fetch(url, {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                jsonrpc: "2.0",
                id: id ?? 1,
                method,
                params
            }),
            signal: AbortSignal.timeout(20000)
        });

        const result = await response.json();

        return res.status(response.ok ? 200 : 502).json(result);

    } catch (error) {
        console.error("Wallet RPC error:", error.message);

        return res.status(502).json({
            error: "RPC temporarily unavailable"
        });
    }
});

app.listen(PORT, "0.0.0.0", () => {
    console.log(`Wallet RPC server running on port ${PORT}`);
});