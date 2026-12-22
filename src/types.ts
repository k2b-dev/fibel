export type ThemeMode = "light" | "dark";

export type LocaleConfig = {
  code: string;
  label: string;
  dir?: "ltr" | "rtl";
};

export type FibelCollectionConfig = {
  id: string;
  label: string;
  description?: string;
  content: string;
  path?: string;
};

export type FibelCollection = {
  id: string;
  label: string;
  description: string;
  content: string;
  path: string;
};

export type FibelRoutingConfig = {
  basePath?: string;
  internalPath?: string;
  assetsPath?: string;
};

export type FibelThemeConfig = {
  /** Six-digit hex color for links and icons, optionally one per mode. */
  accent?: string | { light: string; dark: string };
  defaultMode?: ThemeMode;
  cookieName?: string;
};

export type FibelSeoConfig = {
  favicon?: string;
  ogImage?: string;
  twitterSite?: string;
  disallow?: string[];
};

export type FibelHeaderLinkContext = {
  locale: string;
  pathname: string;
  basePath: string;
  collection?: string;
};

export type FibelHeaderHref = string | ((context: FibelHeaderLinkContext) => string);

export type FibelHeaderLinkConfig = {
  label: string;
  href: FibelHeaderHref;
  /** Path prefix that marks the link as active. Use a function to include the current language. */
  activeWhen?: FibelHeaderHref;
};

export type FibelHeaderConfig = {
  title?: string;
  /** Decorative mark beside the site title. */
  logo?: FibelHeaderHref;
  homeHref?: FibelHeaderHref;
  links?: FibelHeaderLinkConfig[];
  search?: boolean;
  searchLabel?: string;
  searchPlaceholder?: string;
  themeToggle?: boolean;
  mobileNavigation?: boolean;
};

export type NavLink = {
  label: string;
  value: string;
};

export type FooterLink = NavLink;

export type FibelPageLayout = "article" | "full";

export type FibelCustomPageContent = string | ({ default: string } & Record<string, string>);

/** @deprecated Use FibelCustomPageContent. */
export type FibelCustomPageContext = FibelCustomPageContent;

export type FibelPageDocument = {
  body: string;
  scripts?: string;
};

export type FibelDocumentRenderer = (document: FibelPageDocument) => string;

export type FibelCustomPageRenderContext = {
  request: Request;
  page: FibelPage;
  content: {
    markdown: string;
    html: string;
  };
  /** @deprecated Use content. */
  context: {
    markdown: string;
    html: string;
  };
  fibel: FibelContext;
  renderDocument: FibelDocumentRenderer;
};

export type FibelCustomPageRenderResult = string | FibelPageDocument | Response;

type SidebarFields = {
  /** Slug in this language and collection. Defaults to the page one path segment up. */
  navParent?: string;
  /** CSS classes for a decorative icon, supplied by the site. */
  navIcon?: string;
  /** Repeat the parent page as the first child, for example "Overview". */
  navOverview?: string;
};

export type FibelCustomPage = SidebarFields & {
  path: string;
  collection?: string;
  title: string;
  description: string;
  navTitle?: string;
  section?: string;
  order?: number;
  hidden?: boolean;
  tags?: string[];
  date?: string;
  authors?: string[];
  updated?: string;
  image?: string;
  layout?: FibelPageLayout;
  content?: FibelCustomPageContent | ((context: { href: string; basePath: string; hrefFor: (path: string) => string }) => string);
  /** @deprecated Use content. */
  context?: FibelCustomPageContext;
  render: (
    context: FibelCustomPageRenderContext,
  ) => FibelCustomPageRenderResult | Promise<FibelCustomPageRenderResult>;
};

export type FibelConfig = {
  title: string;
  description?: string;
  siteUrl?: string;
  root?: string;
  content?: string;
  collections?: FibelCollectionConfig[];
  defaultCollection?: string;
  assets?: string;
  routing?: FibelRoutingConfig;
  locales?: LocaleConfig[];
  defaultLocale?: string;
  theme?: FibelThemeConfig;
  seo?: FibelSeoConfig;
  header?: FibelHeaderConfig;
  headerLinks?: NavLink[];
  footerLinks?: NavLink[];
  pages?: FibelCustomPage[];
  plugins?: FibelPlugin[];
  /** Repository with the agent skills of this product, for example "github.com/k2b-dev/fibel". */
  skills?: string;
};

export type ResolvedFibelConfig = Required<
  Pick<FibelConfig, "title" | "root" | "content" | "assets">
> & {
  description: string;
  siteUrl?: string;
  collections: FibelCollection[];
  defaultCollection?: string;
  routing: Required<FibelRoutingConfig>;
  locales: LocaleConfig[];
  defaultLocale: string;
  theme: Required<Omit<FibelThemeConfig, "accent">> & { accent?: { light: string; dark: string } };
  seo: { favicon?: string; ogImage?: string; twitterSite?: string; disallow: string[] };
  header: FibelHeaderConfig;
  headerLinks: NavLink[];
  footerLinks: NavLink[];
  pages: FibelCustomPage[];
  plugins: FibelPlugin[];
  skills?: string;
};

export type PageMeta = SidebarFields & {
  title: string;
  description: string;
  navTitle: string;
  section: string;
  order: number;
  hidden: boolean;
  tags: string[];
  date?: string;
  authors: string[];
  updated?: string;
  image?: string;
};

export type Heading = {
  depth: number;
  text: string;
  id: string;
};

export type FibelPage = {
  id: string;
  kind: "markdown" | "custom";
  collection?: FibelCollection;
  locale: LocaleConfig;
  slug: string;
  href: string;
  sourcePath: string;
  raw: string;
  body: string;
  html: string;
  headings: Heading[];
  meta: PageMeta;
  layout: FibelPageLayout;
  render?: FibelCustomPage["render"];
};

export type NavSection = {
  label: string;
  pages: FibelPage[];
};

export type SearchEntry = {
  id: string;
  locale: string;
  collection?: string;
  collectionLabel?: string;
  title: string;
  description: string;
  href: string;
  section: string;
  text: string;
};

export type FibelRoute = {
  path: string;
  scope?: "public" | "internal" | "origin" | "both";
  handler: (request: Request, context: FibelContext) => Response | Promise<Response>;
};

export type HeadTag = (page: FibelPage, context: FibelContext) => string;
export type BodyItem = (page: FibelPage, context: FibelContext) => string;

export type FibelServices = {
  renderMarkdown: (markdown: string, page: FibelPage, context: FibelContext) => string;
  renderPage: (
    page: FibelPage,
    request: Request,
    context: FibelContext,
  ) => string | Response | Promise<string | Response>;
  getTheme: (request: Request, context: FibelContext) => ThemeMode;
  search: (
    query: string,
    locale: string,
    context: FibelContext,
    collection?: string,
    limit?: number,
  ) => SearchEntry[];
};

export type FibelContext = {
  config: ResolvedFibelConfig;
  pages: FibelPage[];
  nav: Map<string, NavSection[]>;
  footerItems: string[];
  headTags: HeadTag[];
  bodyItems: BodyItem[];
  searchIndex: SearchEntry[];
  routes: FibelRoute[];
  services: FibelServices;
};

export type FibelPlugin = {
  name: string;
  setup?: (context: FibelContext) => void | Promise<void>;
  transformContent?: (context: FibelContext) => void | Promise<void>;
  afterContent?: (context: FibelContext) => void | Promise<void>;
  routes?: (context: FibelContext) => FibelRoute[] | Promise<FibelRoute[]>;
};

export type FibelApp = {
  fetch: (request: Request) => Response | Promise<Response>;
  context: FibelContext;
};
