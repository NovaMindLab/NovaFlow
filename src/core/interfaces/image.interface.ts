export interface ImageCropOptions {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ImageResizeOptions {
  width?: number;
  height?: number;
  quality?: number; // 1-100
  maxSizeBytes?: number; // e.g. 2MB platform limit
}

export interface ImageProcessor {
  /**
   * Compresses an image to fit platform limits or optimization specs.
   */
  compress(imagePath: string, options: ImageResizeOptions): Promise<string>;

  /**
   * Crops an image to a specific aspect ratio or region.
   */
  crop(imagePath: string, options: ImageCropOptions): Promise<string>;

  /**
   * Generates a template-based or styling-based cover image using text.
   */
  generateTextCover(title: string, subtitle?: string): Promise<string>;
}

export interface AIImageGenerator {
  /**
   * Generates an image using text-to-image models (e.g. Midjourney, DALL-E, Stable Diffusion).
   */
  generateImage(prompt: string, outputPath: string): Promise<string>;
}

export interface ImageUploader {
  /**
   * Uploads a local image to a target content platform.
   * Returns the platform-specific URL of the uploaded image.
   */
  upload(imagePath: string, accountId: string): Promise<string>;
}
