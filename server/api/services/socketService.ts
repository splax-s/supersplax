import { Server as SocketIOServer } from 'socket.io';

export const setupSocketIO = (io: SocketIOServer) => {
  io.on('connection', (socket) => {
    console.log('Client connected:', socket.id);
    
    socket.on('disconnect', () => {
      console.log('Client disconnected:', socket.id);
    });
    
    // Email real-time events will be implemented here
  });
};
