import { describe, expect, it } from "vitest";

import { plainRecordText, projectErrorText, reviewNotesErrorText } from "./screen-errors";

const failure = (name: string, message: string, code?: string): Error =>
  Object.assign(new Error(message), { name, ...(code ? { code } : {}) });

describe("projectErrorText", () => {
  it("leaves anything that is not an Error, or has no screen sentence, to its own message", () => {
    expect(projectErrorText("disk full")).toBeNull();
    expect(projectErrorText(failure("TypeError", "x is undefined"))).toBeNull();
    expect(projectErrorText(failure("ProjectRepositoryError", "Style name is empty", "invalid-data"))).toBeNull();
    expect(projectErrorText(failure("ProjectPackageError", "Unexpected", "something-new"))).toBeNull();
  });

  it("turns each review and share refusal into the words on the control", () => {
    expect(projectErrorText(failure("Error", "Start review only from a saved version")))
      .toBe("Save first, then start the review.");
    expect(projectErrorText(failure("Error", "Freeze only the current saved revision")))
      .toBe("Approve the saved version before keeping a copy to share.");
    // The same words from a different error type are not a sharing refusal.
    expect(projectErrorText(failure("RangeError", "Start review only from a saved version"))).toBeNull();
  });

  it("explains a failed local artwork store without naming its internals", () => {
    for (const message of ["The desktop artwork store is closed", "Artwork metadata, size, or type is wrong", "Could not read selected artwork bytes."]) {
      expect(projectErrorText(failure("Error", message)))
        .toBe("The image could not be saved or read on this device. Close other InfiniDrip tabs and try again.");
    }
  });

  it("separates reworded repository refusals from internal storage detail", () => {
    expect(projectErrorText(failure("ProjectRepositoryError", "There is no active local project", "invalid-data"))).toBe("Open a project first.");
    expect(projectErrorText(failure("ProjectRepositoryError", "The manifest digest did not match", "invalid-data")))
      .toBe("Your project could not be saved or read. Nothing was changed. Reload and try again.");
    expect(projectErrorText(failure("ProjectRepositoryError", "Aborted", "transaction")))
      .toBe("Your project could not be saved or read. Nothing was changed. Reload and try again.");
  });

  it("explains each backup failure in terms of what happened to the person's files", () => {
    expect(projectErrorText(failure("ProjectPackageError", "x", "missing-asset"))).toContain("artwork file is missing");
    expect(projectErrorText(failure("ProjectPackageError", "x", "limit-exceeded"))).toContain("256 MB");
    expect(projectErrorText(failure("ProjectPackageError", "x", "storage"))).toContain("Nothing was changed");
    expect(projectErrorText(failure("ProjectPackageError", "a file changed during backup creation", "invalid-package")))
      .toContain("changed while it was being written");
    expect(projectErrorText(failure("ProjectPackageError", "bad header", "invalid-package")))
      .toBe("This file is not a usable InfiniDrip backup. Nothing was changed.");
  });
});

describe("plainRecordText", () => {
  it("replaces the internal names in specification messages with everyday words", () => {
    expect(plainRecordText("POM definition sets disagree. T01 data for this tech pack uses the immutable revision."))
      .toBe("measurement definitions disagree. data for this specification uses the saved version.");
    expect(plainRecordText("T02 revisions and the immutable style revision cannot change; see T03."))
      .toBe("versions and the saved version cannot change; see specification.");
    expect(plainRecordText("Tech-pack immutable rows")).toBe("specification saved rows");
  });
});

describe("reviewNotesErrorText", () => {
  const notes = (message: string, code?: string) => failure("ReviewNotesError", message, code);

  it("ignores other errors and keeps messages that say what to enter or choose", () => {
    expect(reviewNotesErrorText(failure("Error", "Enter a note"))).toBeNull();
    expect(reviewNotesErrorText("Enter a note")).toBeNull();
    expect(reviewNotesErrorText(notes("Enter a note of at most 2000 characters."))).toBe("Enter a note of at most 2000 characters.");
    expect(reviewNotesErrorText(notes("Choose a version first", "stale"))).toBe("Choose a version first");
  });

  it("explains each notes failure by its code", () => {
    expect(reviewNotesErrorText(notes("x", "quota-exceeded"))).toContain("out of storage");
    expect(reviewNotesErrorText(notes("x", "blocked"))).toBe("Close other InfiniDrip tabs, then try again.");
    expect(reviewNotesErrorText(notes("x", "project-mismatch"))).toBe("These notes belong to a different project.");
    expect(reviewNotesErrorText(notes("x", "stale"))).toContain("changed in another tab");
    expect(reviewNotesErrorText(notes("x", "unsupported-version"))).toContain("newer InfiniDrip");
    expect(reviewNotesErrorText(notes("x", "wat"))).toBe("This notes file cannot be used. It may be damaged or from another version.");
    expect(reviewNotesErrorText(notes("x"))).toBe("This notes file cannot be used. It may be damaged or from another version.");
  });

  it("passes through the codes whose own sentence already says what to do", () => {
    for (const code of ["unavailable", "closed", "corrupt", "not-found", "rollback-refused", "transaction"]) {
      expect(reviewNotesErrorText(notes(`Sentence for ${code}.`, code))).toBe(`Sentence for ${code}.`);
    }
  });
});
