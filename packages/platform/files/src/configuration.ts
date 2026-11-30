import { FilesInputError, type ObjectStore } from "./contracts";
import { createLocalDiskObjectStore } from "./local-store";
import { createMemoryObjectStore } from "./memory-store";
import { createS3ObjectStore } from "./s3-store";

/**
 * Which store a deployment uses, as a value the host reads from its own
 * environment and hands in. This module never reads the environment: a host
 * that did not configure storage passes `none`, and keeps writing the old way.
 */
export type FilesStorageConfiguration =
  | { driver: "none" }
  | { driver: "memory" }
  | { driver: "local"; directory: string }
  | {
      driver: "s3";
      endpoint: string;
      region: string;
      bucket: string;
      accessKeyId: string;
      secretAccessKey: string;
      forcePathStyle: boolean;
    };

/** The store a configuration names, or null when none is configured. */
export function createObjectStore(
  configuration: FilesStorageConfiguration,
): ObjectStore | null {
  switch (configuration.driver) {
    case "none":
      return null;
    case "memory":
      return createMemoryObjectStore();
    case "local":
      return createLocalDiskObjectStore({
        rootDirectory: configuration.directory,
      });
    case "s3":
      return createS3ObjectStore(configuration);
    default: {
      const unreachable: never = configuration;
      throw new FilesInputError(
        `unknown storage configuration ${String(unreachable)}`,
      );
    }
  }
}
