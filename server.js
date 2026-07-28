const express = require("express");

const app = express();

app.use(express.json());

const rooms = {};

app.get("/", (req, res) => {
    res.send("Lobby server online");
});


app.post("/createRoom", (req, res) => {
    const { code, ip, port } = req.body;

    rooms[code] = {
        ip: ip,
        port: port
    };

    console.log("Created room:", code);

    res.json({
        success: true
    });
});


app.get("/findRoom/:code", (req, res) => {
    console.log("Looking for room:", req.params.code);

    const code = req.params.code;

    if (rooms[code])
    {
        res.json(rooms[code]);
    }
    else
    {
        res.status(404).json({
            success: false
        });
    }
});


const port = process.env.PORT || 3000;

app.listen(port, () => {
    console.log("Server running on port " + port);
});
