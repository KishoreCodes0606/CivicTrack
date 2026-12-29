import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

afterEach(cleanup);

// No live server in unit tests. The live connection's own test replaces this.
vi.mock('socket.io-client', () => ({ io: () => ({ on: () => {}, connect: () => {}, disconnect: () => {} }) }));
