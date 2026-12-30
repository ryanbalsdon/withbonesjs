// Downloads that are shared. `once` remembers what it got for each URL.

/** Makes a function that loads each URL only once. After a failure, the next call tries again. */
export function once<T>(load: (url: string) => Promise<T>): (url: string) => Promise<T> {
  const loaded = new Map<string, Promise<T>>();
  return (url) => {
    let result = loaded.get(url);
    if (!result) {
      result = load(url);
      loaded.set(url, result);
      result.catch(() => loaded.delete(url));
    }
    return result;
  };
}

/** Throws an error with the URL if there is nothing there. */
export async function fetchOk(url: string): Promise<Response> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status} ${response.statusText}`);
  return response;
}
