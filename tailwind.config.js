/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  // Preflight is off: base.css carries the app's own reset. This also
  // keeps --tw-gradient/--tw-blur/--tw-shadow custom-property stubs out
  // of the bundle (grep-slop clean §2).
  corePlugins: { preflight: false },
  theme: {
    extend: {
      // Sizes and colours always come from the CSS token layer (src/styles).
      // Tailwind here is used for layout utilities only.
      screens: { xs: '400px' },
    },
  },
  plugins: [],
};
