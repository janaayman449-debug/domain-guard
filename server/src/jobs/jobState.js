const state = {
  monitoring: {
    running: false,
    lastStartedAt: null,
    lastFinishedAt: null,
    lastResult: null,
    lastError: null,
  },
  notifications: {
    running: false,
    lastStartedAt: null,
    lastFinishedAt: null,
    lastResult: null,
    lastError: null,
  },
  ssl: {
    running: false,
    lastStartedAt: null,
    lastFinishedAt: null,
    lastResult: null,
    lastError: null,
  },
};

function snapshot() {
  return JSON.parse(JSON.stringify(state));
}

module.exports = { state, snapshot };
