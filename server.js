import express from "express";
import http from "http";
import { Server } from "socket.io";
import mongoose from "mongoose";
import cors from "cors";
import dotenv from "dotenv";

// IMPORT FROM LOCAL MODELS ONLY TO AVOID BUFFERING ERROR
import Message from "./models/Message.js";
import Chat from "./models/Chat.js";

dotenv.config();

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: [process.env.CLIENT_URL, "http://localhost:3000"],
    methods: ["GET", "POST"],
    credentials: true,
  },
  transports: ["websocket", "polling"],
});

app.use(cors());
app.use(express.json());

// Health check to verify server is alive
app.get("/", (req, res) => res.send("🚀 Socket Server is Running..."));

mongoose.set("bufferCommands", false);

const connectDB = async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log("✅ MongoDB connected for Socket Server");
  } catch (err) {
    console.error("❌ MongoDB connection error:", err.message);
    process.exit(1);
  }
};
connectDB();

io.on("connection", (socket) => {
  console.log("🟢 User connected:", socket.id);

  // Debugger: Logs every event coming from the client to the server terminal
  socket.onAny((event, payload) => {
    console.log(`📩 Event: ${event}`, payload);
  });

  socket.on("joinChat", (chatId) => {
    if (chatId) {
      socket.join(chatId);
      console.log(`📥 Socket ${socket.id} joined room: ${chatId}`);
    }
  });

  socket.on("sendMessage", async ({ chatId, senderId, text }) => {
    try {
      const message = await Message.create({
        chat: chatId,
        sender: senderId,
        text,
      });

      await Chat.findByIdAndUpdate(chatId, { lastMessage: text });

      // Emit to everyone in the room
      io.to(chatId).emit("newMessage", message);
    } catch (err) {
      console.error("❌ sendMessage Error:", err.message);
    }
  });

  socket.on("markAsRead", async ({ chatId, readerId }) => {
    try {
      await Message.updateMany(
        { chat: chatId, sender: { $ne: readerId }, isRead: false },
        { $set: { isRead: true } }
      );
      io.to(chatId).emit("messagesRead", chatId);
    } catch (err) {
      console.error("❌ markAsRead Error:", err.message);
    }
  });

  socket.on("disconnect", () =>
    console.log("🔴 User disconnected:", socket.id)
  );
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => console.log(`🚀 Server on port ${PORT}`));
