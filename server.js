const express = require("express");

const app = express();
app.use(express.json());

const rooms = {};

app.get("/", (req, res) => {
    res.send("Lobby server online");
});

app.post("/createRoom", async (req, res) => {
    const { code } = req.body;

    try {
        console.log("Starting PlayFlow server for room:", code);

        const response = await fetch("https://api.computeflow.cloud/api/v3/servers/start", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "api-key": process.env.PLAYFLOW_API_KEY
            },
            body: JSON.stringify({
                name: "room-" + code,
                region: "us-east",
                compute_size: "small",
                version_tag: "default",
                ttl: 3600,
                auto_restart: false,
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
            console.error("PlayFlow failed:", error);
            return res.status(500).json({ success: false });
        }

        const server = await response.json();

        console.log("PlayFlow instance created:", server.instance_id);

        rooms[code] = {
            instanceID: server.instance_id,
            ip: null,
            port: 0,
            ready: false
        };

        waitForServer(code, server.instance_id);

        res.json({
            success: true,
            ready: false
        });
    }
    catch (error) {
        console.error("Failed to create room:", error);
        res.status(500).json({ success: false });
    }
});

async function waitForServer(code, instanceID) {
    try {
        while (rooms[code] && !rooms[code].ready) {
            const response = await fetch(
                "https://api.computeflow.cloud/api/v3/servers/" + instanceID,
                {
                    headers: {
                        "api-key": process.env.PLAYFLOW_API_KEY
                    }
                }
            );

            if (!response.ok) {
                console.error("Failed to check PlayFlow server.");
                return;
            }

            const server = await response.json();

            console.log("PlayFlow server status:", server.status);

            if (server.status === "running") {
                const network = server.network_ports.find(x => x.protocol === "udp");

                if (!network) {
                    console.error("No UDP port found for PlayFlow server.");
                    return;
                }

                rooms[code].ip = network.host;
                rooms[code].port = network.external_port;
                rooms[code].ready = true;

                console.log(
                    "Room ready:",
                    code,
                    network.host + ":" + network.external_port
                );

                return;
            }

            if (server.status === "stopped") {
                console.error("PlayFlow server stopped before becoming ready.");
                delete rooms[code];
                return;
            }

            await new Promise(resolve => setTimeout(resolve, 2000));
        }
    }
    catch (error) {
        console.error("Error waiting for PlayFlow server:", error);
    }
}

app.get("/findRoom/:code", (req, res) => {
    console.log("Looking for room:", req.params.code);

    const code = req.params.code;
    const room = rooms[code];

    if (!room) {
        return res.status(404).json({
            success: false
        });
    }

    if (!room.ready) {
        return res.status(202).json({
            success: true,
            ready: false
        });
    }

    res.json({
        success: true,
        ready: true,
        ip: room.ip,
        port: room.port
    });
});

const port = process.env.PORT || 3000;

app.listen(port, () => {
    console.log("Server running on port " + port);
});
