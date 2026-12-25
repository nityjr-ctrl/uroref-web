import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const deepDives = defineCollection({
  loader: glob({ pattern: '**/*.mdx', base: './src/content/deep-dives' }),
  schema: z.object({
    title: z.string(),
    /** Search-result title, when the headline alone does not name the topic. The page heading is unchanged. */
    seoTitle: z.string().optional(),
    description: z.string(),
    date: z.string(),
    /** Defaults to Nity G. Use "UroRef" for an article published in the organisation's name. */
    author: z.string().optional(),
    /** How far the article has been checked, shown under the byline when it needs saying. */
    reviewNote: z.string().optional(),
    tags: z.array(z.string()).optional(),
    anchor: z.string().optional(),
    image: z.string().optional(),
    imageAlt: z.string().optional(),
  }),
});

export const collections = {
  'deep-dives': deepDives,
};
