const phone = globalThis.__PHONE__;

export const getNetworkStateAsync = async () => ({ isConnected: phone.server.mode !== "offline" });
