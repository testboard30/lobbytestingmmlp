const express = require("express");

const app = express();
app.use(express.json());

const rooms = {};

const PLAYFLOW_API = "https://api.computeflow.cloud/api/v3";
const PLAYFLOW_API_KEY = process.env.PLAYFLOW_API_KEY;

app.get("/", (req, res) => {
    res.send("Lobby server online");
});

app.post("/createRoom", async (req, res) => {
    const { code, region } = req.body;

    if (!code) {
        return res.status(400).json({
            success: false,
            error: "Missing room code"
        });
    }

    if (!PLAYFLOW_API_KEY) {
        console.error("PLAYFLOW_API_KEY is missing.");
        return res.status(500).json({
            success: false,
            error: "Server configuration error"
        });
    }

    if (rooms[code]) {
        return res.status(409).json({
            success: false,
            error: "Room already exists"
        });
    }

    const selectedRegion = region || "us-east";

    try {
        console.log(
            "Starting PlayFlow server for room:",
            code,
            "region:",
            selectedRegion
        );

        const response = await fetch(`${PLAYFLOW_API}/servers/start`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "api-key": PLAYFLOW_API_KEY
            },
            body: JSON.stringify({
                name: "room-" + code,
                region: selectedRegion,
                compute_size: "small",
                version_tag: "default",
                ttl: 3600,
                auto_restart: false,
                custom_data: {
                    roomCode: code
                },
                port_configs: [
                    {
                        name: "game",
                        internal_port: 7770,
                        protocol: "udp",
                        tls_enabled: false
                    }
                ]
            })
        });

        if (!response.ok) {
            const error = await response.text();

            console.error(
                "PlayFlow start failed:",
                response.status,
                error
            );

            return res.status(502).json({
                success: false,
                error: "Failed to start PlayFlow server"
            });
        }

        const server = await response.json();

        console.log(
            "PlayFlow server launching:",
            server.instance_id,
            "region:",
            selectedRegion,
            "build:",
            server.version_tag,
            "version:",
            server.version
        );

        rooms[code] = {
            instanceID: server.instance_id,
            ip: "",
            port: 0,
            region: selectedRegion,
            ready: false,
            failed: false
        };

        waitForServer(code, server.instance_id);

        res.status(202).json({
            success: true,
            ready: false,
            code: code,
            region: selectedRegion
        });
    }
    catch (error) {
        console.error("Create room error:", error);

        res.status(500).json({
            success: false,
            error: "Internal server error"
        });
    }
});

async function waitForServer(code, instanceID) {
    try {
        for (let attempt = 0; attempt < 60; attempt++) {
            if (!rooms[code]) {
                return;
            }

            const response = await fetch(
                `${PLAYFLOW_API}/servers/${instanceID}`,
                {
                    headers: {
                        "api-key": PLAYFLOW_API_KEY
                    }
                }
            );

            if (!response.ok) {
                const error = await response.text();

                console.error(
                    "PlayFlow status check failed:",
                    response.status,
                    error
                );

                await sleep(2000);
                continue;
            }

            const server = await response.json();

            console.log(
                "Room",
                code,
                "PlayFlow status:",
                server.status,
                "region:",
                rooms[code].region
            );

            if (server.status === "running") {
                const network = server.network_ports?.find(port =>
                    port.protocol === "udp" &&
                    port.internal_port === 7770
                );

                if (!network) {
                    console.error(
                        "PlayFlow server is running but UDP 7770 mapping was not found."
                    );

                    rooms[code].failed = true;
                    return;
                }

                rooms[code].ip = network.host;
                rooms[code].port = network.external_port;
                rooms[code].ready = true;

                console.log(
                    "Room ready:",
                    code,
                    network.host + ":" + network.external_port,
                    "region:",
                    rooms[code].region
                );

                return;
            }

            if (server.status === "stopped") {
                console.error(
                    "PlayFlow server stopped:",
                    code
                );

                rooms[code].failed = true;
                return;
            }

            await sleep(2000);
        }

        console.error(
            "PlayFlow startup timed out:",
            code
        );

        if (rooms[code]) {
            rooms[code].failed = true;
        }
    }
    catch (error) {
        console.error(
            "PlayFlow polling error:",
            error
        );

        if (rooms[code]) {
            rooms[code].failed = true;
        }
    }
}

app.get("/findRoom/:code", (req, res) => {
    const code = req.params.code.toUpperCase();

    console.log("Looking for room:", code);

    const room = rooms[code];

    if (!room) {
        return res.status(404).json({
            success: false,
            error: "Room not found"
        });
    }

    if (room.failed) {
        return res.status(500).json({
            success: false,
            error: "PlayFlow server failed to start"
        });
    }

    if (!room.ready) {
        return res.status(202).json({
            success: true,
            ready: false,
            code: code,
            region: room.region
        });
    }

    res.json({
        success: true,
        ready: true,
        code: code,
        ip: room.ip,
        port: room.port,
        region: room.region
    });
});

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

const port = process.env.PORT || 3000;

app.listen(port, () => {
    console.log("Server running on port " + port);
});
