export default function (eleventyConfig) {
  eleventyConfig.addFilter("year", () => new Date().getFullYear());
  eleventyConfig.addNunjucksGlobal("faqLd", (faq) =>
    (faq || []).map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: String(a).replace(/<[^>]+>/g, "") } }))
  );
  eleventyConfig.addFilter("feedDate", () => new Date().toUTCString());
  // Bron van elke sollicitatie: verborgen velden in elk sollicitatieformulier. Netlify kent alleen velden die al in de HTML staan,
  // daarom hier bij het bouwen. /assets/bron.js vult ze in de browser (utm, gclid, fbclid, verwijzer).
  const BRON_VELDEN = ["utm_source", "utm_medium", "utm_campaign", "gclid", "fbclid", "verwijzer", "landingspagina", "event_id"]
    .map((n) => `<input type="hidden" name="${n}" value="" data-bron="${n}">`).join("");
  eleventyConfig.addTransform("bron-velden", function (content) {
    if (!(this.page.outputPath || "").endsWith(".html") || !content.includes('name="form-name" value="sollicitatie-')) return content;
    return content.replace(/(<input type="hidden" name="form-name" value="sollicitatie-[^"]*">)/g, "$1" + BRON_VELDEN);
  });
  eleventyConfig.addPassthroughCopy("src/wp-content");
  eleventyConfig.addPassthroughCopy("src/assets");
  eleventyConfig.addPassthroughCopy({ "src/_redirects": "_redirects" });
  eleventyConfig.addPassthroughCopy({ "src/robots.txt": "robots.txt" });
  eleventyConfig.addPassthroughCopy({ "src/llms.txt": "llms.txt" });
  eleventyConfig.addCollection("sitemap", (api) =>
    api.getAll().filter((p) => p.url && !p.data.noindex && p.outputPath?.endsWith(".html"))
  );
  return {
    dir: { input: "src", output: "_site" },
    htmlTemplateEngine: false,
    markdownTemplateEngine: "njk",
  };
}
