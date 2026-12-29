// Only this code means the request was rejected before starting a transaction.
export async function submitRegister(
  send,
  active,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await send();
    } catch (error) {
      if (
        attempt >= 5 ||
        error.response?.status !== 503 ||
        error.response?.data?.error?.code !== "REGISTER_BUSY" ||
        !active()
      )
        throw error;
      await sleep(300 * 2 ** attempt + Math.floor(Math.random() * 500));
      if (!active()) throw error;
    }
  }
}
