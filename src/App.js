import ScrollToTop from "./app/elements/scroll-to-top";
import RootLayout from "./layouts/root-layout";
// import FloatingSocialButtons from "./app/components/FloatingSocialButtons";

// The full-screen loader that used to cover the page for a fixed 500 ms after
// the app had already loaded was removed: it only delayed the first paint.
function App() {
  return (
    <>
      <ScrollToTop />
      <RootLayout />
      {/* <FloatingSocialButtons/> */}
    </>
  );
}

export default App;
