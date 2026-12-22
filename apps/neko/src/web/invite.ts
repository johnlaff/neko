/** The invite token arrives as ?convite=… in the link sent to the owner. */
export const inviteFromUrl = () => new URLSearchParams(window.location.search).get("convite");
