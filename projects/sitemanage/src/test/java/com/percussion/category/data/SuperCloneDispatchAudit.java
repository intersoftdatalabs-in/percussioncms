/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 *
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package com.percussion.category.data;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.fail;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;

/**
 * Bytecode-level audit for issue #7978: {@code com.percussion.share.data.PSAbstractDataObject}
 * exists twice (perc-system copy without {@code clone()}, sitemanage copy with a BeanUtils {@code
 * clone()}), and the WAR classloader may resolve the FQN to the perc-system copy. Any sitemanage
 * {@code clone()} that dispatches to {@code super.clone()} is therefore one class-path ordering
 * away from falling through to {@code Object.clone()}.
 *
 * <p>{@link #assertNoSuperCloneDispatch(Class)} scans the compiled class bytes and fails when the
 * class invokes {@code PSAbstractDataObject.clone()} or {@code Object.clone()} — i.e. exactly the
 * implementations that are vulnerable to the shadowing. Field-copy implementations (no {@code
 * super.clone()}) pass regardless of which base copy the runtime loads.
 */
final class SuperCloneDispatchAudit {

  private SuperCloneDispatchAudit() {}

  static void assertNoSuperCloneDispatch(Class<?> clazz) throws Exception {
    String resource = "/" + clazz.getName().replace('.', '/') + ".class";
    byte[] bytes;
    try (var in = clazz.getResourceAsStream(resource)) {
      assertNotNull(in, "class bytes for " + clazz.getName());
      bytes = in.readAllBytes();
    }
    var buf = ByteBuffer.wrap(bytes).order(ByteOrder.BIG_ENDIAN);
    assertEquals(0xCAFEBABE, buf.getInt(), "not a class file: " + clazz.getName());
    buf.getShort(); // minor version
    buf.getShort(); // major version
    int cpCount = buf.getShort() & 0xFFFF;
    String[] utf8 = new String[cpCount];
    int[] classNameIdx = new int[cpCount];
    int[] refClassIdx = new int[cpCount];
    int[] refNameAndTypeIdx = new int[cpCount];
    boolean[] isMethodRef = new boolean[cpCount];
    int[] nameAndTypeNameIdx = new int[cpCount];
    for (int i = 1; i < cpCount; i++) {
      int tag = buf.get() & 0xFF;
      switch (tag) {
        case 1 -> {
          int len = buf.getShort() & 0xFFFF;
          byte[] b = new byte[len];
          buf.get(b);
          utf8[i] = new String(b, StandardCharsets.UTF_8);
        }
        case 3, 4 -> buf.getInt(); // Integer, Float
        case 5, 6 -> {
          buf.getLong(); // Long, Double
          i++; // occupy two constant-pool slots
        }
        case 7, 8, 16, 19, 20 -> { // Class, String, MethodType, Module, Package
          int a = buf.getShort() & 0xFFFF;
          if (tag == 7) {
            classNameIdx[i] = a;
          }
        }
        case 9, 10, 11, 12, 17, 18 -> { // refs, NameAndType, Dynamic, InvokeDynamic
          int a = buf.getShort() & 0xFFFF;
          int b = buf.getShort() & 0xFFFF;
          if (tag == 10 || tag == 11) {
            isMethodRef[i] = true;
            refClassIdx[i] = a;
            refNameAndTypeIdx[i] = b;
          } else if (tag == 12) {
            nameAndTypeNameIdx[i] = a;
          }
        }
        case 15 -> { // MethodHandle
          buf.get(); // reference kind
          buf.getShort(); // reference index
        }
        default -> fail("unexpected constant-pool tag " + tag + " in " + clazz.getName());
      }
    }
    for (int i = 1; i < cpCount; i++) {
      if (!isMethodRef[i]) {
        continue;
      }
      String owner = utf8[classNameIdx[refClassIdx[i]]];
      String member = utf8[nameAndTypeNameIdx[refNameAndTypeIdx[i]]];
      boolean shadowableBase =
          "com/percussion/share/data/PSAbstractDataObject".equals(owner)
              || "java/lang/Object".equals(owner);
      if (shadowableBase && "clone".equals(member)) {
        fail(
            clazz.getSimpleName()
                + " dispatches to "
                + owner.replace('/', '.')
                + ".clone(): vulnerable to the #7978 base-class shadowing; use a field copy instead.");
      }
    }
    assertTrue(true, "no shadowable super.clone() dispatch in " + clazz.getSimpleName());
  }
}
