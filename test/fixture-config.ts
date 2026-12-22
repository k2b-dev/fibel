import siteConfig from "../fibel.config";
import { defaultPlugins, type FibelConfig } from "../src";

const config = {
  ...siteConfig,
  content: "docs",
  collections: undefined,
  defaultCollection: undefined,
  header: undefined,
  pages: undefined,
  plugins: defaultPlugins(),
  skills: undefined,
} satisfies FibelConfig;

export default config;
