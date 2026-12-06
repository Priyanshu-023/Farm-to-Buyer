// In-app notifications saved in MongoDB and pushed live over Socket.IO to the user's room.
const { Notification } = require('../models');

let io = null;
const setIo = (server) => { io = server; };
const emitTo = (userId, event, payload) => { if (io) io.to(`user:${userId}`).emit(event, payload); };

async function notify(userId, { type, title, body, link }) {
  const n = await Notification.create({ user: userId, type, title, body, link });
  emitTo(String(userId), 'notification', n.toObject());
  return n;
}

function emitOrder(order) {
  const payload = { _id: String(order._id), status: order.status };
  emitTo(String(order.buyer?._id || order.buyer), 'order:update', payload);
  emitTo(String(order.farmer?._id || order.farmer), 'order:update', payload);
}

module.exports = { setIo, notify, emitOrder, emitTo };
