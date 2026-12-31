/** Our logo. It opens the start page, where the other groups are. */
export function HomeLink() {
  return (
    <a className="home" href="/" aria-label="Home">
      <img src="/icon.svg" alt="" />
      <span aria-hidden="true">Home</span>
    </a>
  );
}
