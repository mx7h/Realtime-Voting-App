import { io } from 'socket.io-client';

// Production: same origin as the page. Development: the API server on port 5000,
// or whatever REACT_APP_SOCKET_URL points to.
const url =
  process.env.REACT_APP_SOCKET_URL ||
  (process.env.NODE_ENV === 'production' ? undefined : 'http://localhost:5000');

const socket = io(url, {
  autoConnect: true,
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 10000,
});

export default socket;
