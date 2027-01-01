// REFACTORED: CP-JAVA11
/*
 * Copyright 1999-2025 Percussion Software, Inc.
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

package com.percussion.theme.data;

import static org.apache.commons.lang3.Validate.notNull;

import com.fasterxml.jackson.annotation.JsonRootName;
import com.percussion.share.data.PSAbstractDataObject;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.io.Serializable;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.stream.Collectors;
import net.sf.oval.constraint.NotBlank;
import net.sf.oval.constraint.NotNull;

/** Contains CSS properties for a specific region. */
@XmlRootElement(name = "RegionCSS")
@JsonRootName("RegionCSS")
public class PSRegionCSS extends PSAbstractDataObject
    implements Serializable, Comparable<PSRegionCSS> {
  public static final String REGION_CLASS = ".perc-region";
  private static final long serialVersionUID = 1L;

  @NotBlank @NotNull private String regionName;

  @NotBlank @NotNull private String outerRegionName;

  private ArrayList<Property> properties = new ArrayList<>();

  /** Represents a CSS property for a region. */
  public static class Property extends PSAbstractDataObject implements Serializable {
    private static final long serialVersionUID = 1L;

    @NotBlank @NotNull private String name;
    private String value;

    public Property() {}

    public Property(String name, String value) {
      this.name = name;
      this.value = value;
    }

    @NotBlank
    @NotNull
    public String getName() {
      return name;
    }

    public void setName(String name) {
      this.name = name;
    }

    public String getValue() {
      return value;
    }

    public void setValue(String value) {
      this.value = value;
    }

    @Override
    public boolean equals(Object o) {
      if (this == o) return true;
      if (!(o instanceof Property)) return false;
      var property = (Property) o;
      return Objects.equals(getName(), property.getName())
          && Objects.equals(getValue(), property.getValue());
    }

    @Override
    public int hashCode() {
      return Objects.hash(getName(), getValue());
    }

    @Override
    public String toString() {
      return "Property{" + "name='" + name + '\'' + ", value='" + value + '\'' + '}';
    }
  }

  public PSRegionCSS() {}

  public PSRegionCSS(String outerName, String name) {
    this.outerRegionName = outerName;
    this.regionName = name;
  }

  public void setRegionName(String name) {
    this.regionName = name;
  }

  /**
   * Gets the name of the region that contains the CSS properties. If this is the name of the outer
   * region, then this is the same as {@link #getOuterRegionName()}.
   *
   * @return region name, should not be blank for a valid object.
   */
  @NotBlank
  @NotNull
  public String getRegionName() {
    return regionName;
  }

  /**
   * Gets the most outer region name.
   *
   * @return the outer region name, should not be blank for a valid object.
   */
  @NotBlank
  @NotNull
  public String getOuterRegionName() {
    return outerRegionName;
  }

  public void setOuterRegionName(String outName) {
    outerRegionName = outName;
  }

  /**
   * Gets the region CSS properties.
   *
   * @return CSS properties, never {@code null}.
   */
  public List<Property> getProperties() {
    return properties;
  }

  @SuppressWarnings("unchecked")
  public void setProperties(List<Property> props) {
    notNull(props);
    if (props instanceof ArrayList) {
      properties = (ArrayList<Property>) props;
    } else {
      properties = new ArrayList<>(props);
    }
  }

  /**
   * Returns the CSS string representation for this region.
   *
   * @return CSS string, never {@code null}.
   */
  public String getAsCSSString() {
    var buffer = new StringBuilder();

    if (outerRegionName == null) return buffer.toString();

    addAsCSSStringRegionName(buffer, outerRegionName);

    if (!outerRegionName.equalsIgnoreCase(regionName)) addAsCSSStringRegionName(buffer, regionName);

    buffer.append("{\n");
    addAsCSSStringProperties(buffer);
    buffer.append("}\n");

    return buffer.toString();
  }

  private void addAsCSSStringRegionName(StringBuilder buffer, String name) {
    buffer.append("#").append(escapeRegionId(name)).append(REGION_CLASS).append(" ");
  }

  /**
   * Escapes a region id for a CSS id selector: backslashes first, then dots. Region ids allow
   * dots (for example {@code new.name}); an unescaped dot in {@code #new.name.perc-region} would
   * select id {@code new} with class {@code name} instead of id {@code new.name}. The order
   * matters — escaping dots first would let a pre-existing backslash hijack the inserted escape
   * (a backslash before a dot would turn an id selector into id+class, CodeQL 2160 class; backend
   * twin of the TypeScript fix in PR #9817). Behavior is unchanged for valid region ids, which
   * contain no backslashes.
   */
  private static String escapeRegionId(String name) {
    return name == null ? null : name.replace("\\", "\\\\").replace(".", "\\.");
  }

  private void addAsCSSStringProperties(StringBuilder buffer) {
    // Java 11: Use streams for property string generation
    buffer.append(
        properties.stream()
            .map(p -> "   " + p.getName() + ": " + p.getValue() + ";\n")
            .collect(Collectors.joining()));
  }

  @Override
  public int compareTo(PSRegionCSS other) {
    int outer = outerRegionName.compareTo(other.outerRegionName);
    if (outer != 0) {
      return outer;
    }
    return regionName.compareTo(other.regionName);
  }

  @Override
  public boolean equals(Object o) {
    if (this == o) return true;
    if (!(o instanceof PSRegionCSS)) return false;
    var that = (PSRegionCSS) o;
    return Objects.equals(getRegionName(), that.getRegionName())
        && Objects.equals(getOuterRegionName(), that.getOuterRegionName())
        && Objects.equals(getProperties(), that.getProperties());
  }

  @Override
  public int hashCode() {
    return Objects.hash(getRegionName(), getOuterRegionName(), getProperties());
  }

  @Override
  public String toString() {
    return "PSRegionCSS{"
        + "regionName='"
        + regionName
        + '\''
        + ", outerRegionName='"
        + outerRegionName
        + '\''
        + ", properties="
        + properties
        + '}';
  }
}
