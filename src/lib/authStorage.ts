/**
 * Where the sign-in is kept on this device. Only Supabase's session is stored,
 * never the password.
 *
 * Remember me ticked: localStorage, so the person stays signed in.
 * Not ticked: sessionStorage, which the browser clears when the tab is closed.
 */
let rememberChoice: boolean | null = null

/** Call just before signing in. */
export const setRememberMe = (remember: boolean) => {
  rememberChoice = remember
}

export const authStorage = {
  getItem: (key: string) => sessionStorage.getItem(key) ?? localStorage.getItem(key),
  setItem: (key: string, value: string) => {
    // After a page refresh there is no choice in memory, so keep using the place already in use.
    const remember = rememberChoice ?? sessionStorage.getItem(key) === null
    const [keep, clear] = remember ? [localStorage, sessionStorage] : [sessionStorage, localStorage]
    keep.setItem(key, value)
    clear.removeItem(key)
  },
  removeItem: (key: string) => {
    sessionStorage.removeItem(key)
    localStorage.removeItem(key)
  },
}
