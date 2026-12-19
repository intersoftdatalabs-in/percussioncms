/*
 * Copyright 1999-2023 Percussion Software, Inc.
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

package com.percussion.rest.contenttypes;

import com.percussion.rest.ObjectLockSummary;
import com.percussion.system.utils.PSSiteManageBean;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.ArraySchema;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.ExampleObject;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.parameters.RequestBody;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.ws.rs.*;
import jakarta.ws.rs.core.Context;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.core.UriInfo;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Locale;
import org.apache.cxf.jaxrs.ext.multipart.Attachment;
import org.apache.cxf.jaxrs.ext.multipart.ContentDisposition;
import org.springframework.beans.factory.annotation.Autowired;

@PSSiteManageBean(value = "restContentTypesResource")
@Path("/contenttypes")
@XmlRootElement
@Tag(name = "Content Types", description = "Content Type operations")
public class ContentTypesResource {

  private final IContentTypesAdaptor adaptor;

  @Context private UriInfo uriInfo;

  public ContentTypesResource() {
    this.adaptor = null;
  }

  @Autowired
  public ContentTypesResource(IContentTypesAdaptor adaptor) {
    this.adaptor = adaptor;
  }

  /** Package-private test hook so unit tests need not reflect on {@code uriInfo}. */
  void setUriInfo(UriInfo uriInfo) {
    this.uriInfo = uriInfo;
  }

  private IContentTypesAdaptor requireAdaptor() {
    if (adaptor == null) {
      throw new IllegalStateException(
          "ContentTypes adaptor not configured (resource constructed without injection)");
    }
    return adaptor;
  }

  /**
   * Map adaptor failures to HTTP status without sniffing message substrings (names such as {@code
   * percBlockquote} must not become 409).
   */
  private static WebApplicationException mapMutationFailure(RuntimeException e) {
    if (e instanceof WebApplicationException wae) {
      return wae;
    }
    if (e instanceof ContentTypeDesignLockException) {
      String msg = e.getMessage() != null ? e.getMessage() : "Conflict";
      return new WebApplicationException(msg, 409);
    }
    if (e instanceof IllegalArgumentException) {
      return new WebApplicationException(e.getMessage(), 400);
    }
    if (e instanceof IllegalStateException) {
      return new WebApplicationException(e, 500);
    }
    return new WebApplicationException(e, 500);
  }

  @GET
  @Path("/")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "List available ContentTypes",
      description = "Lists all available Content Types on the system.  Not filtered by security.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(
                    array = @ArraySchema(schema = @Schema(implementation = ContentType.class)),
                    examples =
                        @ExampleObject(
                            value =
                                "{\n"
                                    + "  \"ContentType\": [\n"
                                    + "    {\n"
                                    + "      \"description\": \"The Content Type for Page Template"
                                    + " items\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 303,\n"
                                    + "        \"stringValue\": \"0-2-303\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-303\",\n"
                                    + "        \"uuid\": 303\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"percPageTemplate\",\n"
                                    + "      \"name\": \"percPageTemplate\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"description\": \"\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 301,\n"
                                    + "        \"stringValue\": \"0-2-301\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-301\",\n"
                                    + "        \"uuid\": 301\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"page\",\n"
                                    + "      \"name\": \"percPage\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"description\": \"\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 307,\n"
                                    + "        \"stringValue\": \"0-2-307\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-307\",\n"
                                    + "        \"uuid\": 307\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"HTML\",\n"
                                    + "      \"name\": \"percRawHtmlAsset\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"description\": \"\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 305,\n"
                                    + "        \"stringValue\": \"0-2-305\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-305\",\n"
                                    + "        \"uuid\": 305\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"percUserProfile\",\n"
                                    + "      \"name\": \"percUserProfile\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"description\": \"\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 311,\n"
                                    + "        \"stringValue\": \"0-2-311\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-311\",\n"
                                    + "        \"uuid\": 311\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"Simple Text\",\n"
                                    + "      \"name\": \"percSimpleTextAsset\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"description\": \"\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 309,\n"
                                    + "        \"stringValue\": \"0-2-309\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-309\",\n"
                                    + "        \"uuid\": 309\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"Rich Text\",\n"
                                    + "      \"name\": \"percRichTextAsset\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"description\": \"Content Type for basic Managed"
                                    + " Navigation Content Items.\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 314,\n"
                                    + "        \"stringValue\": \"0-2-314\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-314\",\n"
                                    + "        \"uuid\": 314\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"Navon\",\n"
                                    + "      \"name\": \"rffNavon\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"description\": \"Managed Navigation Content Item"
                                    + " used in the root Folder of a Site.  The Site root Folder"
                                    + " must contain a NavTree Content Item for Managed Navigation"
                                    + " to work.\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 315,\n"
                                    + "        \"stringValue\": \"0-2-315\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-315\",\n"
                                    + "        \"uuid\": 315\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"NavTree\",\n"
                                    + "      \"name\": \"rffNavTree\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"description\": \"A binary image file used in Managed"
                                    + " Navigation.\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 313,\n"
                                    + "        \"stringValue\": \"0-2-313\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-313\",\n"
                                    + "        \"uuid\": 313\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"Nav Image\",\n"
                                    + "      \"name\": \"rffNavImage\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"description\": \"\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 1726,\n"
                                    + "        \"stringValue\": \"0-2-1726\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-1726\",\n"
                                    + "        \"uuid\": 1726\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"percSocialButtons\",\n"
                                    + "      \"name\": \"percSocialButtons\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"description\": \"A binary image file used in Managed"
                                    + " Navigation.\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 2239,\n"
                                    + "        \"stringValue\": \"0-2-2239\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-2239\",\n"
                                    + "        \"uuid\": 2239\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"Nav Image\",\n"
                                    + "      \"name\": \"percNavImage\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"description\": \"Stores all property data for all"
                                    + " widgets.\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 2237,\n"
                                    + "        \"stringValue\": \"0-2-2237\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-2237\",\n"
                                    + "        \"uuid\": 2237\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"PSWidgetProperties\",\n"
                                    + "      \"name\": \"PSWidgetProperties\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"description\": \"\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 1730,\n"
                                    + "        \"stringValue\": \"0-2-1730\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-1730\",\n"
                                    + "        \"uuid\": 1730\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"Open Graph\",\n"
                                    + "      \"name\": \"percOpenGraph\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"description\": \"\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 1728,\n"
                                    + "        \"stringValue\": \"0-2-1728\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-1728\",\n"
                                    + "        \"uuid\": 1728\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"percImageSlider\",\n"
                                    + "      \"name\": \"percImageSlider\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"description\": \"\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 1223,\n"
                                    + "        \"stringValue\": \"0-2-1223\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-1223\",\n"
                                    + "        \"uuid\": 1223\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"percDirectory\",\n"
                                    + "      \"name\": \"percDirectory\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"description\": \"Content Type for basic Managed"
                                    + " Navigation Content Items.\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 324,\n"
                                    + "        \"stringValue\": \"0-2-324\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-324\",\n"
                                    + "        \"uuid\": 324\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"Navon\",\n"
                                    + "      \"name\": \"percNavon\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"description\": \"\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 1732,\n"
                                    + "        \"stringValue\": \"0-2-1732\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-1732\",\n"
                                    + "        \"uuid\": 1732\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"Twitter Cards\",\n"
                                    + "      \"name\": \"percTwitterCards\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"description\": \"Managed Navigation Content Item"
                                    + " used in the root Folder of a Site.  The Site root Folder"
                                    + " must contain a NavTree Content Item for Managed Navigation"
                                    + " to work.\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 325,\n"
                                    + "        \"stringValue\": \"0-2-325\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-325\",\n"
                                    + "        \"uuid\": 325\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"NavTree\",\n"
                                    + "      \"name\": \"percNavTree\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"description\": \"\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 1221,\n"
                                    + "        \"stringValue\": \"0-2-1221\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-1221\",\n"
                                    + "        \"uuid\": 1221\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"percDepartment\",\n"
                                    + "      \"name\": \"percDepartment\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"description\": \"\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 1227,\n"
                                    + "        \"stringValue\": \"0-2-1227\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-1227\",\n"
                                    + "        \"uuid\": 1227\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"percPerson\",\n"
                                    + "      \"name\": \"percPerson\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"description\": \"Manages binary files other than"
                                    + " images, such as .pdf or .doc.\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 331,\n"
                                    + "        \"stringValue\": \"0-2-331\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-331\",\n"
                                    + "        \"uuid\": 331\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"File\",\n"
                                    + "      \"name\": \"percFileAsset\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"description\": \"\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 1225,\n"
                                    + "        \"stringValue\": \"0-2-1225\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-1225\",\n"
                                    + "        \"uuid\": 1225\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"percOrganization\",\n"
                                    + "      \"name\": \"percOrganization\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"description\": \"\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 329,\n"
                                    + "        \"stringValue\": \"0-2-329\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-329\",\n"
                                    + "        \"uuid\": 329\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"Event\",\n"
                                    + "      \"name\": \"percEventAsset\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"description\": \"A widget that displays an 'accept"
                                    + " consent' dialog on the website.\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 1356,\n"
                                    + "        \"stringValue\": \"0-2-1356\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-1356\",\n"
                                    + "        \"uuid\": 1356\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"percCookieConsent\",\n"
                                    + "      \"name\": \"percCookieConsent\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"description\": \"\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 333,\n"
                                    + "        \"stringValue\": \"0-2-333\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-333\",\n"
                                    + "        \"uuid\": 333\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"percFileAutoList\",\n"
                                    + "      \"name\": \"percFileAutoList\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"description\": \"\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 339,\n"
                                    + "        \"stringValue\": \"0-2-339\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-339\",\n"
                                    + "        \"uuid\": 339\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"Comments Form\",\n"
                                    + "      \"name\": \"percCommentsFormAsset\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"description\": \"\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 337,\n"
                                    + "        \"stringValue\": \"0-2-337\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-337\",\n"
                                    + "        \"uuid\": 337\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"Form\",\n"
                                    + "      \"name\": \"percFormAsset\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"description\": \"\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 343,\n"
                                    + "        \"stringValue\": \"0-2-343\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-343\",\n"
                                    + "        \"uuid\": 343\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"percBlogIndexAsset\",\n"
                                    + "      \"name\": \"percBlogIndexAsset\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"description\": \"\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 341,\n"
                                    + "        \"stringValue\": \"0-2-341\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-341\",\n"
                                    + "        \"uuid\": 341\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"Page Auto List\",\n"
                                    + "      \"name\": \"percPageAutoList\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"description\": \"Category widget\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 347,\n"
                                    + "        \"stringValue\": \"0-2-347\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-347\",\n"
                                    + "        \"uuid\": 347\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"Categories\",\n"
                                    + "      \"name\": \"percCategoryList\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"description\": \"Tag widget\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 345,\n"
                                    + "        \"stringValue\": \"0-2-345\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-345\",\n"
                                    + "        \"uuid\": 345\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"Tags\",\n"
                                    + "      \"name\": \"percTagList\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"description\": \"\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 351,\n"
                                    + "        \"stringValue\": \"0-2-351\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-351\",\n"
                                    + "        \"uuid\": 351\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"Archives\",\n"
                                    + "      \"name\": \"percArchiveList\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"description\": \"\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 861,\n"
                                    + "        \"stringValue\": \"0-2-861\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-861\",\n"
                                    + "        \"uuid\": 861\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"preRedirectWidget\",\n"
                                    + "      \"name\": \"preRedirectWidget\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"description\": \"\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 349,\n"
                                    + "        \"stringValue\": \"0-2-349\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-349\",\n"
                                    + "        \"uuid\": 349\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"Calendar\",\n"
                                    + "      \"name\": \"percCalendarAsset\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"description\": \"Title Widget\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 355,\n"
                                    + "        \"stringValue\": \"0-2-355\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-355\",\n"
                                    + "        \"uuid\": 355\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"percTitleAsset\",\n"
                                    + "      \"name\": \"percTitleAsset\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"description\": \"\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 353,\n"
                                    + "        \"stringValue\": \"0-2-353\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-353\",\n"
                                    + "        \"uuid\": 353\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"Image Auto List\",\n"
                                    + "      \"name\": \"percImageAutoList\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"description\": \"A widget to read rss feeds.\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 359,\n"
                                    + "        \"stringValue\": \"0-2-359\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-359\",\n"
                                    + "        \"uuid\": 359\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"RSS\",\n"
                                    + "      \"name\": \"percRssAsset\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"description\": \"\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 357,\n"
                                    + "        \"stringValue\": \"0-2-357\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-357\",\n"
                                    + "        \"uuid\": 357\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"Blog Post\",\n"
                                    + "      \"name\": \"percBlogPostAsset\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"description\": \"This is a system contenttype for"
                                    + " folders.\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 101,\n"
                                    + "        \"stringValue\": \"0-2-101\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-101\",\n"
                                    + "        \"uuid\": 101\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"Folder\",\n"
                                    + "      \"name\": \"Folder\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"description\": \"\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 363,\n"
                                    + "        \"stringValue\": \"0-2-363\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-363\",\n"
                                    + "        \"uuid\": 363\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"Registration Asset (Deprecated)\",\n"
                                    + "      \"name\": \"percRegistrationAsset\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"description\": \"Login Asset for Content"
                                    + " configuration.\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 361,\n"
                                    + "        \"stringValue\": \"0-2-361\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-361\",\n"
                                    + "        \"uuid\": 361\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"Login\",\n"
                                    + "      \"name\": \"percLoginAsset\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"description\": \"\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 367,\n"
                                    + "        \"stringValue\": \"0-2-367\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-367\",\n"
                                    + "        \"uuid\": 367\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"Secure Login (Deprecated)\",\n"
                                    + "      \"name\": \"percSecureLogin\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"description\": \"\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 365,\n"
                                    + "        \"stringValue\": \"0-2-365\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-365\",\n"
                                    + "        \"uuid\": 365\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"Polls\",\n"
                                    + "      \"name\": \"percPollAsset\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"description\": \"\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 1011,\n"
                                    + "        \"stringValue\": \"0-2-1011\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-1011\",\n"
                                    + "        \"uuid\": 1011\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"percLocalLanguage\",\n"
                                    + "      \"name\": \"percLocalLanguage\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"description\": \"\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 369,\n"
                                    + "        \"stringValue\": \"0-2-369\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-369\",\n"
                                    + "        \"uuid\": 369\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"Image Asset\",\n"
                                    + "      \"name\": \"percImageAsset\"\n"
                                    + "    },\n"
                                    + "    {\n"
                                    + "      \"description\": \"\",\n"
                                    + "      \"guid\": {\n"
                                    + "        \"hostId\": 0,\n"
                                    + "        \"longValue\": 1009,\n"
                                    + "        \"stringValue\": \"0-2-1009\",\n"
                                    + "        \"type\": 2,\n"
                                    + "        \"untypedString\": \"0-1009\",\n"
                                    + "        \"uuid\": 1009\n"
                                    + "      },\n"
                                    + "      \"hideFromMenu\": false,\n"
                                    + "      \"label\": \"percDefaultLanguage\",\n"
                                    + "      \"name\": \"percDefaultLanguage\"\n"
                                    + "    }\n"
                                    + "  ]\n"
                                    + "}"))),
        @ApiResponse(responseCode = "404", description = "No Content Types found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public List<ContentType> listContentTypes() {
    return new ContentTypeList(requireAdaptor().listContentTypes(uriInfo.getBaseUri()));
  }

  @GET
  @Path("/by-site/{id}")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "List available Content Types by Site",
      description = "Lists Content Types available for a site.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(
                    array = @ArraySchema(schema = @Schema(implementation = ContentType.class)))),
        @ApiResponse(responseCode = "404", description = "No Content Types found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public List<ContentType> getContentTypesBySite(@PathParam("id") int siteId) {
    return new ContentTypeList(requireAdaptor().listContentTypes(uriInfo.getBaseUri(), siteId));
  }

  @GET
  @Consumes({MediaType.APPLICATION_JSON})
  @Path("/by-filter")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "List available Content Types by Filter",
      description = "Lists Content Types available for a given filter.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(
                    array = @ArraySchema(schema = @Schema(implementation = ContentType.class)))),
        @ApiResponse(responseCode = "404", description = "No Content Types found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public List<ContentType> listContentTypesByFilter(
      @RequestBody(
              description = "ContentTypeFilter to use for listing content types.",
              required = true,
              content = @Content(schema = @Schema(implementation = ContentTypeFilter.class)))
          @Valid
          ContentTypeFilter filter) {
    try {
      List<ContentType> results =
          requireAdaptor().listContentTypesByFilter(uriInfo.getBaseUri(), filter);
      if (results == null || results.isEmpty()) {
        throw new WebApplicationException("Not Found.", 404);
      }
      return results;
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      // Preserve cause so log analysis retains the original stack/type
      throw new WebApplicationException(e, 500);
    }
  }

  @POST
  @Path("/")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Create a content type",
      description =
          "Admin. Creates and persists a content type via IPSContentDesignWs.createContentTypes"
              + " then saveContentTypes (Workbench Finish, not an unsaved stub). Name is required,"
              + " must be unique (case-insensitive), and must not contain spaces. Optional label,"
              + " description, and enabled are applied before save. Omitted enabled defaults to"
              + " true. Returns the new ContentTypeDetail (GET by name is then 200). Duplicate"
              + " name is 409 at catalog check and at persist, including reserved system types"
              + " such as Folder. Rename uses PUT .../name. Delete uses DELETE .../{idOrName} with"
              + " a held lock.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Created and saved",
            content = @Content(schema = @Schema(implementation = ContentTypeDetail.class))),
        @ApiResponse(
            responseCode = "400",
            description = "Invalid name (blank, whitespace, or wildcard)"),
        @ApiResponse(
            responseCode = "403",
            description = "Admin role required, or request has no session/user"),
        @ApiResponse(
            responseCode = "409",
            description =
                "A content type with that name exists (including reserved system types such as"
                    + " Folder)"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ContentTypeDetail createContentType(ContentTypeDetail body) {
    try {
      return requireAdaptor().createContentType(uriInfo.getBaseUri(), body);
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Imports one Workbench-equivalent content-type design XML (CD-14). Create-only: a name that
   * already exists is 409. Does not steal design locks. Admin only.
   *
   * @param xml {@code ItemDefData} design XML (same document as GET /contenttypes/{idOrName}/export
   *     when that export is installed, otherwise the Workbench content-type export)
   * @return created ContentTypeDetail; name round-trips from the XML
   */
  @POST
  @Path("/import")
  @Consumes({MediaType.APPLICATION_XML, MediaType.TEXT_XML})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Import content type design XML",
      description =
          "Admin-only CD-14 import of one content type from Workbench-equivalent design XML"
              + " (ItemDefData; same document as GET /contenttypes/{idOrName}/export when that"
              + " export is installed, otherwise the Workbench content-type export). Creates via"
              + " IPSContentDesignWs.createContentTypes then saveContentTypes with release=true."
              + " Duplicate name is 409 (no replace). Does not acquire locks on existing types or"
              + " steal locks. Save releases the new object's create lock. The imported type is"
              + " then GET /contenttypes/{name} 200.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Imported",
            content = @Content(schema = @Schema(implementation = ContentTypeDetail.class))),
        @ApiResponse(responseCode = "400", description = "Invalid or missing ItemDefData XML"),
        @ApiResponse(responseCode = "403", description = "Caller is not Admin"),
        @ApiResponse(
            responseCode = "409",
            description = "Content type name already exists (no replace policy)"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ContentTypeDetail importContentType(
      @RequestBody(
              required = true,
              description = "Workbench-equivalent ItemDefData content-type design XML",
              content = @Content(mediaType = MediaType.APPLICATION_XML))
          String xml) {
    try {
      ContentTypeDetail detail = requireAdaptor().importContentType(uriInfo.getBaseUri(), xml);
      if (detail == null) {
        throw new WebApplicationException("Failed to import content type", 500);
      }
      return detail;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Copies one content type to a new unique name, including design fields. Admin only. Does not
   * lock or change the source. Folder and Managed Navigation types cannot be copied.
   *
   * @param idOrName source uuid or internal name
   * @param body Jackson root {@code ContentTypeName}; {@code name} is the new internal name
   * @return created ContentTypeDetail
   */
  @POST
  @Path("/{idOrName}/copy")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Copy a content type",
      description =
          "Admin. Copies one content type to a new unique name, including design fields, via"
              + " the same ItemDefData document as export/import. Does not lock or modify the"
              + " source. Duplicate or illegal names are 409/400. Folder and Managed Navigation"
              + " system types cannot be copied (400). Jackson root wrap is ContentTypeName.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Copied",
            content = @Content(schema = @Schema(implementation = ContentTypeDetail.class))),
        @ApiResponse(
            responseCode = "400",
            description =
                "Invalid name, or system content type that cannot be copied (Folder, navigation)"),
        @ApiResponse(responseCode = "403", description = "Caller is not Admin"),
        @ApiResponse(responseCode = "404", description = "Source content type not found"),
        @ApiResponse(responseCode = "409", description = "A content type with the new name exists"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ContentTypeDetail copyContentType(
      @PathParam("idOrName") String idOrName, ContentTypeName body) {
    if (body == null || body.getName() == null || body.getName().trim().isEmpty()) {
      throw new WebApplicationException("name is required", 400);
    }
    try {
      ContentTypeDetail detail =
          requireAdaptor().copyContentType(uriInfo.getBaseUri(), idOrName, body.getName());
      if (detail == null) {
        throw new WebApplicationException("Content type not found: " + idOrName, 404);
      }
      return detail;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @GET
  @Path("/{idOrName}")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Get content type design summary",
      description =
          "Content type detail including field catalog. Field rows include control property"
              + " names and values. Choice catalogs and property write use"
              + " GET/PUT .../fields/{fieldName}/controlProperties. Field rule expressions use"
              + " GET/PUT .../fields/{fieldName}/ruleExpressions. Local field create/delete uses"
              + " POST/DELETE .../fields (see designGaps).",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = ContentTypeDetail.class))),
        @ApiResponse(responseCode = "404", description = "Content type not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ContentTypeDetail getContentType(@PathParam("idOrName") String idOrName) {
    try {
      ContentTypeDetail detail = requireAdaptor().getContentType(uriInfo.getBaseUri(), idOrName);
      if (detail == null) {
        throw new WebApplicationException("Content type not found: " + idOrName, 404);
      }
      return detail;
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      // Preserve cause so log analysis retains the original stack/type
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Downloads Workbench-equivalent content-type design XML (CD-14 export). Import is a later slice.
   * Read-only: does not acquire or steal design locks.
   *
   * @param idOrName content type uuid or unique name
   * @return XML attachment named from the content type name
   */
  @GET
  @Path("/{idOrName}/export")
  @Produces({MediaType.APPLICATION_XML, MediaType.TEXT_XML})
  @Operation(
      summary = "Export content type design XML",
      description =
          "Admin-only CD-14 export of one content type as Workbench-equivalent design"
              + " XML (loaded via IPSContentDesignWs). Read-only: does not acquire or steal"
              + " locks. Import is not implemented on this path. Content-Disposition filename"
              + " is derived from the content type name.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Design XML",
            content = @Content(mediaType = MediaType.APPLICATION_XML)),
        @ApiResponse(responseCode = "403", description = "Caller is not Admin"),
        @ApiResponse(responseCode = "404", description = "Content type not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public Response exportContentType(@PathParam("idOrName") String idOrName) {
    try {
      ContentTypeExport exported =
          requireAdaptor().exportContentType(uriInfo.getBaseUri(), idOrName);
      if (exported == null || exported.getXml() == null) {
        throw new WebApplicationException("Content type not found: " + idOrName, 404);
      }
      String filename = exportFilename(exported.getName());
      return Response.ok(exported.getXml(), MediaType.APPLICATION_XML)
          .header("Content-Disposition", contentDispositionAttachment(filename))
          .build();
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Characters stripped from HTTP download filenames (RFC 6266 {@code Content-Disposition}).
   * Protocol-level filename sanitization, not filesystem path construction: both separators are
   * replaced on every OS on purpose so a download filename can never act as a path on any client
   * platform. Deliberately not {@code File.separator}.
   */
  private static final String EXPORT_FILENAME_FORBIDDEN = "\"/\\:*?<>|";

  /**
   * Basename for {@code Content-Disposition}. Strips characters that are unsafe in HTTP filenames
   * and Windows Explorer downloads (quotes, controls, path separators, {@code * ? < > |}). Not a
   * filesystem path.
   */
  static String exportFilename(String contentTypeName) {
    String raw = contentTypeName == null ? "" : contentTypeName.trim();
    StringBuilder sb = new StringBuilder();
    for (int i = 0; i < raw.length(); i++) {
      char c = raw.charAt(i);
      if (c <= 31 || c == 127 || EXPORT_FILENAME_FORBIDDEN.indexOf(c) >= 0) {
        sb.append('_');
      } else {
        sb.append(c);
      }
    }
    String base = sb.toString().trim();
    if (base.isEmpty()) {
      base = "contenttype";
    }
    if (!base.toLowerCase(Locale.ROOT).endsWith(".xml")) {
      base = base + ".xml";
    }
    return base;
  }

  /**
   * RFC 6266 {@code Content-Disposition}: ASCII {@code filename} fallback plus RFC 5987 {@code
   * filename*} so non-ASCII names decode on Windows/browser clients.
   */
  static String contentDispositionAttachment(String filename) {
    return "attachment; filename=\""
        + asciiFilenameFallback(filename)
        // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #6525) —
        // RFC 6266 wire literal: the backslash is the Java escape for the quoted-filename
        // delimiter, not a filesystem path join; byte-identical on all platforms by protocol
        // (same class as the #5825/#5875 protocol-level filename documentation above).
        + "\"; filename*=UTF-8''"
        + rfc5987Encode(filename);
  }

  static String asciiFilenameFallback(String filename) {
    StringBuilder sb = new StringBuilder();
    for (int i = 0; i < filename.length(); i++) {
      char c = filename.charAt(i);
      if (c >= 32 && c <= 126 && c != '"' && c != '\\') {
        sb.append(c);
      } else {
        sb.append('_');
      }
    }
    String base = sb.toString().trim();
    boolean onlyDotsAndUnderscores = true;
    for (int i = 0; i < base.length(); i++) {
      char c = base.charAt(i);
      if (c != '_' && c != '.') {
        onlyDotsAndUnderscores = false;
        break;
      }
    }
    if (base.isEmpty() || onlyDotsAndUnderscores) {
      return "contenttype.xml";
    }
    return base;
  }

  static String rfc5987Encode(String value) {
    byte[] bytes = value.getBytes(StandardCharsets.UTF_8);
    StringBuilder sb = new StringBuilder();
    for (byte b : bytes) {
      int ub = b & 0xff;
      if ((ub >= 'a' && ub <= 'z')
          || (ub >= 'A' && ub <= 'Z')
          || (ub >= '0' && ub <= '9')
          || ub == '.'
          || ub == '-'
          || ub == '_') {
        sb.append((char) ub);
      } else {
        sb.append('%');
        String hex = Integer.toHexString(ub).toUpperCase(Locale.ROOT);
        if (hex.length() == 1) {
          sb.append('0');
        }
        sb.append(hex);
      }
    }
    return sb.toString();
  }

  @PUT
  @Path("/{idOrName}")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Update content type design fields",
      description =
          "Admin. Requires a design-session lock already held by the current user/session"
              + " (POST .../lock). Locks expire after 30 minutes; a PUT after expiry returns 409"
              + " and the client must re-lock. The save load extends a still-valid lock (it does"
              + " not release). Applies mutable fields (label, description, enabled, per-field"
              + " searchable/occurrence, local field display labels, parent and child field-set"
              + " display order via fields[].sequence, allowedWorkflows +"
              + " defaultWorkflow, allowedTemplates)"
              + " and saves without releasing the lock (POST .../unlock). Association lists:"
              + " omit/null = leave unchanged; non-null list = full replace (empty clears"
              + " workflows/templates). GET responses always include association arrays (may be"
              + " empty). Template refs are validated before the content-type save — an"
              + " unknown name/guid fails 400 with nothing persisted. The template"
              + " associations are still written after the content-type save in a separate"
              + " design call — if that write itself fails, meta/field/workflow changes may"
              + " already be committed (error message indicates partial success; retry the"
              + " template update via PUT .../allowedTemplates). Name/id and system field"
              + " structure are not changed — rename uses PUT .../name. Field rule expressions"
              + " use PUT"
              + " .../fields/{fieldName}/ruleExpressions. Control property values use PUT"
              + " .../fields/{fieldName}/controlProperties. Local field create/delete uses"
              + " POST/DELETE .../fields (held lock). Create uses POST /contenttypes."
              + " Rename uses PUT .../name. Delete uses DELETE .../{idOrName} with a held lock.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Updated (lock is still held)",
            content = @Content(schema = @Schema(implementation = ContentTypeDetail.class))),
        @ApiResponse(
            responseCode = "400",
            description =
                "Invalid input (blank local field display label, label write on"
                    + " system/shared field, unknown child field set, duplicate"
                    + " field sequence, or unresolvable allowed template"
                    + " name/guid — nothing is saved in that case)"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(
            responseCode = "404",
            description = "Content type or field not found"),
        @ApiResponse(
            responseCode = "409",
            description = "Design lock required, or locked by another user"),
        @ApiResponse(
            responseCode = "500",
            description =
                "Error — may indicate partial success when the template association write"
                    + " itself fails after the content type was already saved (retry the"
                    + " template update)"),
      })
  public ContentTypeDetail updateContentType(
      @PathParam("idOrName") String idOrName, ContentTypeDetail body) {
    try {
      ContentTypeDetail detail =
          requireAdaptor().updateContentType(uriInfo.getBaseUri(), idOrName, body);
      if (detail == null) {
        throw new WebApplicationException("Content type not found: " + idOrName, 404);
      }
      return detail;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @POST
  @Path("/{idOrName}/lock")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Lock content type design session",
      description =
          "Acquires a self-only design-session lock for the current Admin user via the content"
              + " design web service (IPSContentDesignWs.loadContentTypes with lock=true,"
              + " overrideLock=false). Does not save. Locks expire after 30 minutes"
              + " (PSObjectLock.LOCK_INTERVAL). Re-lock by the same session user extends the lock."
              + " remainingTime is the actual remaining minutes from the lock service."
              + " lockAcquiredTime is the server-stamped acquisition instant (#8000);"
              + " lastSaveTime is reserved and currently null — clients track saves locally.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Locked",
            content = @Content(schema = @Schema(implementation = ObjectLockSummary.class))),
        @ApiResponse(responseCode = "400", description = "Invalid id or wildcard name"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Content type not found"),
        @ApiResponse(responseCode = "409", description = "Locked by another user"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ObjectLockSummary lockContentType(@PathParam("idOrName") String idOrName) {
    try {
      ObjectLockSummary summary =
          requireAdaptor().lockContentType(uriInfo.getBaseUri(), idOrName);
      if (summary == null) {
        throw new WebApplicationException("Content type not found: " + idOrName, 404);
      }
      // #8000: stamp the acquisition instant so lock-status chrome can show
      // lock user + lock date/time without trusting client clocks.
      if (summary.getLockAcquiredTime() == null
          || summary.getLockAcquiredTime().isBlank()) {
        summary.setLockAcquiredTime(OffsetDateTime.now(ZoneOffset.UTC).toString());
      }
      return summary;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @POST
  @Path("/{idOrName}/unlock")
  @Operation(
      summary = "Unlock content type design session",
      description =
          "Releases a design-session lock owned by the current Admin user/session. Does not save."
              + " Locks held by another user are not stolen (409).",
      responses = {
        @ApiResponse(responseCode = "204", description = "Unlocked"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Content type not found"),
        @ApiResponse(responseCode = "409", description = "Locked by another user"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public Response unlockContentType(@PathParam("idOrName") String idOrName) {
    try {
      Boolean released = requireAdaptor().unlockContentType(uriInfo.getBaseUri(), idOrName);
      if (released == null) {
        throw new WebApplicationException("Content type not found: " + idOrName, 404);
      }
      return Response.noContent().build();
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @DELETE
  @Path("/{idOrName}")
  @Operation(
      summary = "Delete content type",
      description =
          "Admin. Deletes a content type via IPSContentDesignWs.deleteContentTypes. Requires a"
              + " design-session lock already held by the current user/session (POST .../lock)."
              + " Does not steal locks. Does not cascade items (ignoreDependencies=false); in-use"
              + " types with dependents fail clearly. Following GET .../{idOrName} is 404 after a"
              + " successful delete.",
      responses = {
        @ApiResponse(responseCode = "204", description = "Deleted"),
        @ApiResponse(
            responseCode = "400",
            description = "Invalid id/name, or design WS rejected in-use type (dependents)"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Content type not found"),
        @ApiResponse(
            responseCode = "409",
            description = "Design lock required, or locked by another user"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public Response deleteContentType(@PathParam("idOrName") String idOrName) {
    try {
      Boolean deleted = requireAdaptor().deleteContentType(uriInfo.getBaseUri(), idOrName);
      if (deleted == null) {
        throw new WebApplicationException("Content type not found: " + idOrName, 404);
      }
      return Response.noContent().build();
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @PUT
  @Path("/{idOrName}/enabled")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Enable or disable a content type",
      description =
          "CD-13 design action: sets the content type enabled flag for runtime use. Admin only."
              + " Requires a design-session lock already held by the current user (POST"
              + " .../lock). Does not acquire or release the lock. GET .../{idOrName} reflects"
              + " enabled after a successful PUT. Jackson root wrap is ContentTypeEnabled.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Updated (lock is still held)",
            content = @Content(schema = @Schema(implementation = ContentTypeDetail.class))),
        @ApiResponse(responseCode = "400", description = "enabled is required"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Content type not found"),
        @ApiResponse(
            responseCode = "409",
            description = "Design lock required, or locked by another user"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ContentTypeDetail setContentTypeEnabled(
      @PathParam("idOrName") String idOrName, ContentTypeEnabled body) {
    if (body == null || body.getEnabled() == null) {
      throw new WebApplicationException("enabled is required", 400);
    }
    try {
      ContentTypeDetail detail =
          requireAdaptor()
              .setContentTypeEnabled(uriInfo.getBaseUri(), idOrName, body.getEnabled());
      if (detail == null) {
        throw new WebApplicationException("Content type not found: " + idOrName, 404);
      }
      return detail;
    } catch (RuntimeException e) {
      throw mapEnabledFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @PUT
  @Path("/{idOrName}/hideFromMenu")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Hide a content type from menus or show it again",
      description =
          "CD-01 meta write: sets the content type hide-from-menu flag for runtime menus."
              + " Admin only. Requires a design-session lock already held by the current user"
              + " (POST .../lock). Does not acquire or release the lock. GET .../{idOrName}"
              + " reflects hideFromMenu after a successful PUT. Jackson root wrap is"
              + " ContentTypeHideFromMenu.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Updated (lock is still held)",
            content = @Content(schema = @Schema(implementation = ContentTypeDetail.class))),
        @ApiResponse(responseCode = "400", description = "hideFromMenu is required"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Content type not found"),
        @ApiResponse(
            responseCode = "409",
            description = "Design lock required, or locked by another user"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ContentTypeDetail setContentTypeHideFromMenu(
      @PathParam("idOrName") String idOrName, ContentTypeHideFromMenu body) {
    if (body == null || body.getHideFromMenu() == null) {
      throw new WebApplicationException("hideFromMenu is required", 400);
    }
    try {
      ContentTypeDetail detail =
          requireAdaptor()
              .setContentTypeHideFromMenu(uriInfo.getBaseUri(), idOrName, body.getHideFromMenu());
      if (detail == null) {
        throw new WebApplicationException("Content type not found: " + idOrName, 404);
      }
      return detail;
    } catch (RuntimeException e) {
      throw mapEnabledFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @GET
  @Path("/{idOrName}/searchIndexing")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Get content type search indexing flag",
      description =
          "CD-10: returns the type-level search indexing flag (Workbench Properties"
              + " \"Enable searching for this Content Type\"). Maps the root mapper field-set"
              + " isUserSearchable. Default is on. Distinct from per-field searchable on PUT"
              + " detail. No design lock is required. Jackson root wrap is"
              + " ContentTypeSearchIndexing.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(schema = @Schema(implementation = ContentTypeSearchIndexing.class))),
        @ApiResponse(responseCode = "404", description = "Content type not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ContentTypeSearchIndexing getContentTypeSearchIndexing(
      @PathParam("idOrName") String idOrName) {
    try {
      ContentTypeSearchIndexing out =
          requireAdaptor().getContentTypeSearchIndexing(uriInfo.getBaseUri(), idOrName);
      if (out == null) {
        throw new WebApplicationException("Content type not found: " + idOrName, 404);
      }
      return out;
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @PUT
  @Path("/{idOrName}/searchIndexing")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Enable or disable type-level search indexing",
      description =
          "CD-10 design action: sets the content type root field-set isUserSearchable flag"
              + " (Workbench Properties \"Enable searching for this Content Type\"). Admin only."
              + " Requires a design-session lock already held by the current user (POST"
              + " .../lock). Does not acquire or release the lock. Distinct from per-field"
              + " searchable on PUT detail. Default is on. Jackson root wrap is"
              + " ContentTypeSearchIndexing.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Updated (lock is still held)",
            content =
                @Content(schema = @Schema(implementation = ContentTypeSearchIndexing.class))),
        @ApiResponse(responseCode = "400", description = "searchIndexing is required"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Content type not found"),
        @ApiResponse(
            responseCode = "409",
            description = "Design lock required, or locked by another user"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ContentTypeSearchIndexing setContentTypeSearchIndexing(
      @PathParam("idOrName") String idOrName, ContentTypeSearchIndexing body) {
    if (body == null || body.getSearchIndexing() == null) {
      throw new WebApplicationException("searchIndexing is required", 400);
    }
    try {
      ContentTypeSearchIndexing out =
          requireAdaptor()
              .setContentTypeSearchIndexing(
                  uriInfo.getBaseUri(), idOrName, body.getSearchIndexing());
      if (out == null) {
        throw new WebApplicationException("Content type not found: " + idOrName, 404);
      }
      return out;
    } catch (RuntimeException e) {
      throw mapEnabledFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @GET
  @Path("/{idOrName}/icon")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Get content type icon strategy",
      description =
          "CD-11 GET: icon source (none, specified, fromFileField) and value (file path/name or"
              + " field name). No design lock is required. none has no value. Does not return"
              + " icon binaries. Jackson root wrap is ContentTypeIcon.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = ContentTypeIcon.class))),
        @ApiResponse(responseCode = "404", description = "Content type not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ContentTypeIcon getContentTypeIcon(@PathParam("idOrName") String idOrName) {
    try {
      ContentTypeIcon out = requireAdaptor().getContentTypeIcon(uriInfo.getBaseUri(), idOrName);
      if (out == null) {
        throw new WebApplicationException("Content type not found: " + idOrName, 404);
      }
      return out;
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @PUT
  @Path("/{idOrName}/icon")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Set content type icon strategy",
      description =
          "CD-11 design action: sets icon source (none, specified, fromFileField) and value."
              + " Admin only. Requires a design-session lock already held by the current user"
              + " (POST .../lock). Does not acquire or release the lock. none clears value."
              + " Non-none with a blank value is 400. Does not upload icon binaries. GET"
              + " .../icon reflects the strategy after a successful PUT. Jackson root wrap is"
              + " ContentTypeIcon.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Updated (lock is still held)",
            content = @Content(schema = @Schema(implementation = ContentTypeIcon.class))),
        @ApiResponse(
            responseCode = "400",
            description = "source is required, invalid, or non-none value is blank"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Content type not found"),
        @ApiResponse(
            responseCode = "409",
            description = "Design lock required, or locked by another user"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ContentTypeIcon setContentTypeIcon(
      @PathParam("idOrName") String idOrName, ContentTypeIcon body) {
    if (body == null || body.getSource() == null || body.getSource().trim().isEmpty()) {
      throw new WebApplicationException("source is required", 400);
    }
    String source = body.getSource().trim();
    if (!ContentTypeIcon.isKnownSource(source)) {
      throw new WebApplicationException(
          "source must be none, specified, or fromFileField", 400);
    }
    if (!ContentTypeIcon.isNone(source)
        && (body.getValue() == null || body.getValue().trim().isEmpty())) {
      throw new WebApplicationException("value is required when source is not none", 400);
    }
    try {
      ContentTypeIcon out =
          requireAdaptor()
              .setContentTypeIcon(uriInfo.getBaseUri(), idOrName, source, body.getValue());
      if (out == null) {
        throw new WebApplicationException("Content type not found: " + idOrName, 404);
      }
      return out;
    } catch (RuntimeException e) {
      throw mapEnabledFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @POST
  @Path("/{idOrName}/icon/upload")
  @Consumes(MediaType.MULTIPART_FORM_DATA)
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Upload content type icon binary",
      description =
          "CD-11 design action: uploads a binary icon image file (.png, .gif, .jpg, .jpeg, .ico)"
              + " to rx_resources/images/ContentTypeIcons/ and sets icon source to specified."
              + " Admin only. Requires a design-session lock already held by the current user"
              + " (POST .../lock). Does not acquire or release the lock. Jackson root wrap is"
              + " ContentTypeIcon.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Uploaded and icon strategy updated (lock is still held)",
            content = @Content(schema = @Schema(implementation = ContentTypeIcon.class))),
        @ApiResponse(
            responseCode = "400",
            description = "No file sent, invalid filename/extension, or empty/oversized file"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Content type not found"),
        @ApiResponse(
            responseCode = "409",
            description = "Design lock required, or locked by another user"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ContentTypeIcon uploadContentTypeIcon(
      @PathParam("idOrName") String idOrName, List<Attachment> attachments) {
    if (attachments == null || attachments.isEmpty()) {
      throw new WebApplicationException("No icon file sent", 400);
    }
    Attachment att = attachments.get(0);
    if (att == null) {
      throw new WebApplicationException("No icon file sent", 400);
    }
    ContentDisposition cd = att.getContentDisposition();
    String filename = cd != null ? cd.getFilename() : null;
    if (filename == null || filename.trim().isEmpty()) {
      throw new WebApplicationException("Icon filename is required", 400);
    }
    try (InputStream in = att.getObject(InputStream.class)) {
      if (in == null) {
        throw new WebApplicationException("Icon file content is required", 400);
      }
      ContentTypeIcon out =
          requireAdaptor().uploadContentTypeIcon(uriInfo.getBaseUri(), idOrName, filename, in);
      if (out == null) {
        throw new WebApplicationException("Content type not found: " + idOrName, 404);
      }
      return out;
    } catch (RuntimeException e) {
      throw mapEnabledFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @PUT
  @Path("/{idOrName}/name")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Rename a content type",
      description =
          "CD-01 design action: sets the content type internal name. Admin only. Requires a"
              + " design-session lock already held by the current user (POST .../lock). Does not"
              + " acquire or release the lock. The new name must be unique (case-insensitive) and"
              + " must not contain spaces or wildcards. Bulk PUT .../{idOrName} does not change"
              + " name. After success, GET .../{oldName} is 404; GET by id returns the new name."
              + " Jackson root wrap is ContentTypeName.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Renamed (lock is still held)",
            content = @Content(schema = @Schema(implementation = ContentTypeDetail.class))),
        @ApiResponse(
            responseCode = "400",
            description = "name is required, invalid, contains spaces, or collides"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Content type not found"),
        @ApiResponse(
            responseCode = "409",
            description = "Design lock required, or locked by another user"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ContentTypeDetail renameContentType(
      @PathParam("idOrName") String idOrName, ContentTypeName body) {
    if (body == null || body.getName() == null || body.getName().trim().isEmpty()) {
      throw new WebApplicationException("name is required", 400);
    }
    try {
      ContentTypeDetail detail =
          requireAdaptor().renameContentType(uriInfo.getBaseUri(), idOrName, body.getName());
      if (detail == null) {
        throw new WebApplicationException("Content type not found: " + idOrName, 404);
      }
      return detail;
    } catch (RuntimeException e) {
      throw mapEnabledFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Maps enable/disable failures. Typed lock conflicts are 409; do not infer 409 from generic
   * IllegalStateException message substrings.
   */
  private static WebApplicationException mapEnabledFailure(RuntimeException e) {
    if (e instanceof WebApplicationException wae) {
      return wae;
    }
    if (e instanceof ContentTypeDesignLockException) {
      String msg = e.getMessage() != null ? e.getMessage() : "Conflict";
      return new WebApplicationException(msg, 409);
    }
    if (e instanceof IllegalArgumentException) {
      return new WebApplicationException(e.getMessage(), 400);
    }
    return new WebApplicationException(e, 500);
  }

  @PUT
  @Path("/{idOrName}/allowedWorkflows")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Replace content type allowed-workflow associations",
      description =
          "CD-08 design action: full-replace of allowedWorkflows (and optional defaultWorkflow)."
              + " Admin only. Requires a design-session lock already held by the current user"
              + " (POST .../lock). Does not acquire or release the lock. Empty allowedWorkflows"
              + " clears associations. Workflow ids are validated (name or guid of an existing"
              + " workflow). GET .../{idOrName} reflects the new set. Jackson root wrap is"
              + " ContentTypeWorkflows.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Updated (lock is still held)",
            content = @Content(schema = @Schema(implementation = ContentTypeDetail.class))),
        @ApiResponse(
            responseCode = "400",
            description = "allowedWorkflows is required, or a workflow id is invalid"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Content type not found"),
        @ApiResponse(
            responseCode = "409",
            description = "Design lock required, or locked by another user"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ContentTypeDetail setAllowedWorkflows(
      @PathParam("idOrName") String idOrName, ContentTypeWorkflows body) {
    if (body == null || body.getAllowedWorkflows() == null) {
      throw new WebApplicationException("allowedWorkflows is required", 400);
    }
    try {
      ContentTypeDetail detail =
          requireAdaptor()
              .setAllowedWorkflows(
                  uriInfo.getBaseUri(),
                  idOrName,
                  body.getAllowedWorkflows(),
                  body.getDefaultWorkflow());
      if (detail == null) {
        throw new WebApplicationException("Content type not found: " + idOrName, 404);
      }
      return detail;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      throw mapWriteFailure(e);
    }
  }

  @GET
  @Path("/{idOrName}/allowedTemplates")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "List allowed templates for a content type",
      description =
          "Read-only list of templates associated with the content type (CD-12 GET). No design"
              + " lock is required. Empty list means none. Same association set as"
              + " ContentTypeDetail.allowedTemplates.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = NamedObjectRefList.class))),
        @ApiResponse(responseCode = "404", description = "Content type not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public NamedObjectRefList getAllowedTemplates(@PathParam("idOrName") String idOrName) {
    try {
      List<NamedObjectRef> items =
          requireAdaptor().getAllowedTemplates(uriInfo.getBaseUri(), idOrName);
      if (items == null) {
        throw new WebApplicationException("Content type not found: " + idOrName, 404);
      }
      return asNamedObjectRefList(items);
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @PUT
  @Path("/{idOrName}/allowedTemplates")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Replace allowed templates for a content type",
      description =
          "Full-replace of allowed template associations (CD-12). Requires a design-session lock"
              + " already held by the current user (POST .../lock when that slice is installed, or"
              + " an equivalent design lock). Does not acquire or release the lock. Empty list"
              + " clears associations. Template refs must include a resolvable name or guid."
              + " After PUT, GET on this path (or GET content type detail) lists the new set.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Replaced",
            content = @Content(schema = @Schema(implementation = NamedObjectRefList.class))),
        @ApiResponse(responseCode = "400", description = "Invalid template id/name or body"),
        @ApiResponse(responseCode = "404", description = "Content type not found"),
        @ApiResponse(
            responseCode = "409",
            description = "Design lock not held by the current user"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public NamedObjectRefList replaceAllowedTemplates(
      @PathParam("idOrName") String idOrName, List<NamedObjectRef> body) {
    try {
      List<NamedObjectRef> items =
          requireAdaptor().replaceAllowedTemplates(uriInfo.getBaseUri(), idOrName, body);
      if (items == null) {
        throw new WebApplicationException("Content type not found: " + idOrName, 404);
      }
      return asNamedObjectRefList(items);
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      throw mapWriteFailure(e);
    }
  }

  @GET
  @Path("/{idOrName}/itemExits")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Get item-level exits and validations for a content type",
      description =
          "CD-09 GET: item-level input/output translations, validations, and pipe pre/post"
              + " exits. No design lock is required. Empty lists mean none. Apply-when rules on"
              + " translations/validations are in applyWhen (condition is a GET summary)."
              + " Jackson root wrap is ContentTypeItemExits.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = ContentTypeItemExits.class))),
        @ApiResponse(responseCode = "404", description = "Content type not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ContentTypeItemExits getItemExits(@PathParam("idOrName") String idOrName) {
    try {
      ContentTypeItemExits out = requireAdaptor().getItemExits(uriInfo.getBaseUri(), idOrName);
      if (out == null) {
        throw new WebApplicationException("Content type not found: " + idOrName, 404);
      }
      return out;
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @PUT
  @Path("/{idOrName}/itemExits")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Replace item-level exits and validations for a content type",
      description =
          "CD-09 PUT: full replace of item-level inputTranslations, outputTranslations, and"
              + " validations via IPSContentDesignWs.saveContentTypes. Requires a held"
              + " design-session lock (POST .../lock). Does not acquire or release the lock."
              + " Empty lists clear. preExits/postExits omitted leave pipe extensions unchanged;"
              + " empty list clears. Each exit needs a resolvable extension FQN. applyWhen on"
              + " translations/validations is written (empty list clears; omit preserves matching"
              + " GET rows). Invalid operators or type=reference are 400. Jackson root wrap is"
              + " ContentTypeItemExits.",
      requestBody =
          @RequestBody(
              required = true,
              content =
                  @Content(schema = @Schema(implementation = ContentTypeItemExits.class))),
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Replaced (lock is still held)",
            content = @Content(schema = @Schema(implementation = ContentTypeItemExits.class))),
        @ApiResponse(
            responseCode = "400",
            description =
                "Missing required lists, invalid extension FQN, invalid applyWhen, or"
                    + " design-save validation (wrong item-level extension interface /"
                    + " SAVE_FAILED validation)"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Content type not found"),
        @ApiResponse(
            responseCode = "409",
            description = "Design lock not held by the current user"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ContentTypeItemExits replaceItemExitsFromJson(
      @PathParam("idOrName") String idOrName, java.io.InputStream jsonBody) {
    try {
      byte[] raw = jsonBody == null ? new byte[0] : jsonBody.readAllBytes();
      String json = new String(raw, java.nio.charset.StandardCharsets.UTF_8);
      return replaceItemExits(idOrName, ContentTypeItemExitsJsonReader.parse(json));
    } catch (java.io.IOException e) {
      throw new WebApplicationException("Invalid item-exits body", 400);
    }
  }

  /**
   * Replace item-level exits. Package tests call this with a bound DTO; HTTP PUT uses {@link
   * #replaceItemExitsFromJson} so CXF UNWRAP_ROOT_VALUE cannot drop required lists (#3895 / #3905).
   */
  public ContentTypeItemExits replaceItemExits(
      String idOrName, ContentTypeItemExits body) {
    if (body == null
        || body.getInputTranslations() == null
        || body.getOutputTranslations() == null
        || body.getValidations() == null) {
      throw new WebApplicationException(
          "inputTranslations, outputTranslations, and validations are required", 400);
    }
    try {
      ContentTypeItemExits out =
          requireAdaptor().replaceItemExits(uriInfo.getBaseUri(), idOrName, body);
      if (out == null) {
        throw new WebApplicationException("Content type not found: " + idOrName, 404);
      }
      return out;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      throw mapWriteFailure(e);
    }
  }

  @POST
  @Path("/{idOrName}/fields")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Add a local field to a content type",
      description =
          "CD-03. Admin. Adds a persistable local field (backend column + display mapping) via"
              + " IPSContentDesignWs.loadContentTypes / saveContentTypes. Requires a held"
              + " design-session lock (POST .../lock). Does not acquire or release the lock. Body"
              + " name is required, unique case-insensitive on the type, and must be a letter"
              + " followed by letters, digits, or underscore. Optional dataType defaults to text."
              + " Optional searchable and occurrence/required use the same rules as PUT field"
              + " patches. Optional fieldSet names an existing child field set, or creates a named"
              + " complex child when missing. Duplicate field is 409. Missing type is 404."
              + " Include an existing system or shared field with POST .../fields/include"
              + " (CD-04).",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Field added (lock is still held)",
            content = @Content(schema = @Schema(implementation = ContentTypeDetail.class))),
        @ApiResponse(responseCode = "400", description = "Invalid field input"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Content type not found"),
        @ApiResponse(
            responseCode = "409",
            description =
                "A field with that name exists, or design lock not held by the current user"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ContentTypeDetail addLocalField(
      @PathParam("idOrName") String idOrName, ContentTypeField body) {
    try {
      ContentTypeDetail detail =
          requireAdaptor().addLocalField(uriInfo.getBaseUri(), idOrName, body);
      if (detail == null) {
        throw new WebApplicationException("Content type not found: " + idOrName, 404);
      }
      return detail;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      throw mapWriteFailure(e);
    }
  }

  @DELETE
  @Path("/{idOrName}/fields/{fieldName}")
  @Operation(
      summary = "Delete a local field from a content type",
      description =
          "CD-03. Admin. Removes a local field and its display mapping via"
              + " IPSContentDesignWs.saveContentTypes. Requires a held design-session lock (POST"
              + " .../lock). Does not acquire or release the lock. System and shared fields are"
              + " not removed (400). Missing type or field is 404.",
      responses = {
        @ApiResponse(responseCode = "204", description = "Deleted (lock is still held)"),
        @ApiResponse(responseCode = "400", description = "Invalid name, or field is not local"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Content type or field not found"),
        @ApiResponse(
            responseCode = "409",
            description = "Design lock not held by the current user"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public Response deleteLocalField(
      @PathParam("idOrName") String idOrName, @PathParam("fieldName") String fieldName) {
    try {
      Boolean deleted =
          requireAdaptor().deleteLocalField(uriInfo.getBaseUri(), idOrName, fieldName);
      if (deleted == null) {
        throw new WebApplicationException("Content type not found: " + idOrName, 404);
      }
      return Response.noContent().build();
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      throw mapWriteFailure(e);
    }
  }

  @POST
  @Path("/{idOrName}/fieldSets")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Create a child field set on a content type",
      description =
          "CD-03. Admin. Creates a complex-child PSFieldSet with a parent display-mapper"
              + " container via IPSContentDesignWs.saveContentTypes and seeds one persistable"
              + " local text field (the CMS cannot render a mapped child set with zero field"
              + " mappings) with its display mapping and child backend table. Requires a held"
              + " design-session lock (POST .../lock). Does not acquire or release the lock."
              + " Body name is required (letter, then letters/digits/underscore; unique"
              + " case-insensitive on the type). Optional label (stored with a trailing colon),"
              + " errorLabel, repeatability (zeroOrMore | oneOrMore | count), count (> 0),"
              + " parent-mapper sequence (zero-based among child field-set container mappings),"
              + " and initialFieldName (seed field name; defaults to a collision-safe"
              + " rx_<setName>). Duplicate set or explicit seed field name is 409. Missing type"
              + " is 404. Jackson root wrap is ContentTypeFieldSet.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Created (lock is still held)",
            content = @Content(schema = @Schema(implementation = ContentTypeDetail.class))),
        @ApiResponse(responseCode = "400", description = "Invalid field-set input"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Content type not found"),
        @ApiResponse(
            responseCode = "409",
            description = "Child field set name already exists, or design lock not held"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ContentTypeDetail createChildFieldSet(
      @PathParam("idOrName") String idOrName, ContentTypeFieldSet body) {
    if (body == null) {
      throw new WebApplicationException("body is required", 400);
    }
    try {
      ContentTypeDetail detail =
          requireAdaptor().createChildFieldSet(uriInfo.getBaseUri(), idOrName, body);
      if (detail == null) {
        throw new WebApplicationException("Content type not found: " + idOrName, 404);
      }
      return detail;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      throw mapWriteFailure(e);
    }
  }

  @PUT
  @Path("/{idOrName}/fieldSets/{fieldSetName}")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Update child field-set display metadata",
      description =
          "CD-03. Admin. Updates one child PSFieldSet via IPSContentDesignWs.saveContentTypes:"
              + " container label / errorLabel, repeatability / count, and parent-mapper"
              + " sequence. Requires a held design-session lock (POST .../lock). Does not acquire"
              + " or release the lock. Omitted properties leave the stored value unchanged."
              + " Blank label is 400; invalid repeatability/count/sequence is 400; unknown type"
              + " or set is 404; unlocked is 409. Returns updated ContentTypeDetail. Jackson root"
              + " wrap is ContentTypeFieldSet.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Updated (lock is still held)",
            content = @Content(schema = @Schema(implementation = ContentTypeDetail.class))),
        @ApiResponse(responseCode = "400", description = "Invalid metadata input"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Content type or child set not found"),
        @ApiResponse(
            responseCode = "409",
            description = "Design lock not held by the current user"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ContentTypeDetail updateChildFieldSet(
      @PathParam("idOrName") String idOrName,
      @PathParam("fieldSetName") String fieldSetName,
      ContentTypeFieldSet body) {
    if (body == null) {
      throw new WebApplicationException("body is required", 400);
    }
    try {
      ContentTypeDetail detail =
          requireAdaptor()
              .updateChildFieldSet(uriInfo.getBaseUri(), idOrName, fieldSetName, body);
      if (detail == null) {
        throw new WebApplicationException("Content type not found: " + idOrName, 404);
      }
      return detail;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      throw mapWriteFailure(e);
    }
  }

  @PUT
  @Path("/{idOrName}/fieldSets/{fieldSetName}/name")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Rename a child field set",
      description =
          "CD-03. Admin. Renames one child PSFieldSet via IPSContentDesignWs.saveContentTypes;"
              + " the parent display-mapper container ref and nested mapper field-set ref follow"
              + " the new name. Requires a held design-session lock (POST .../lock). Does not"
              + " acquire or release the lock. Body name is required and unique on the type"
              + " (case-insensitive). Invalid name is 400; unknown type/set is 404; duplicate is"
              + " 409. Returns updated ContentTypeDetail. Jackson root wrap is"
              + " ContentTypeFieldSet.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Renamed (lock is still held)",
            content = @Content(schema = @Schema(implementation = ContentTypeDetail.class))),
        @ApiResponse(responseCode = "400", description = "Invalid new field-set name"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Content type or child set not found"),
        @ApiResponse(
            responseCode = "409",
            description = "Duplicate child field-set name, or design lock not held"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ContentTypeDetail renameChildFieldSet(
      @PathParam("idOrName") String idOrName,
      @PathParam("fieldSetName") String fieldSetName,
      ContentTypeFieldSet body) {
    if (body == null || body.getName() == null || body.getName().trim().isEmpty()) {
      throw new WebApplicationException("name is required", 400);
    }
    try {
      ContentTypeDetail detail =
          requireAdaptor()
              .renameChildFieldSet(uriInfo.getBaseUri(), idOrName, fieldSetName, body.getName());
      if (detail == null) {
        throw new WebApplicationException("Content type not found: " + idOrName, 404);
      }
      return detail;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      throw mapWriteFailure(e);
    }
  }

  @DELETE
  @Path("/{idOrName}/fieldSets/{fieldSetName}")
  @Operation(
      summary = "Delete a child field set",
      description =
          "CD-03. Admin. Removes a complex-child PSFieldSet, its member fields, and its parent"
              + " display-mapper container mapping via IPSContentDesignWs.saveContentTypes."
              + " Requires a held design-session lock (POST .../lock). Does not acquire or"
              + " release the lock. Backend tables are not dropped. Unknown type or set is 404;"
              + " unlocked is 409.",
      responses = {
        @ApiResponse(responseCode = "204", description = "Deleted (lock is still held)"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Content type or child set not found"),
        @ApiResponse(
            responseCode = "409",
            description = "Design lock not held by the current user"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public Response deleteChildFieldSet(
      @PathParam("idOrName") String idOrName, @PathParam("fieldSetName") String fieldSetName) {
    try {
      Boolean deleted =
          requireAdaptor().deleteChildFieldSet(uriInfo.getBaseUri(), idOrName, fieldSetName);
      if (deleted == null) {
        throw new WebApplicationException("Content type not found: " + idOrName, 404);
      }
      return Response.noContent().build();
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      throw mapWriteFailure(e);
    }
  }

  @POST
  @Path("/{idOrName}/fields/include")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Include a system or shared field into a content type",
      description =
          "CD-04. Admin. Includes an existing system or shared field by name and origin"
              + " (fieldType) via IPSContentDesignWs.loadContentTypes / saveContentTypes."
              + " Requires a held design-session lock (POST .../lock). Does not acquire or"
              + " release the lock. Does not steal another user's lock. Origin stays system or"
              + " shared (the field is not copied as local). Body name is required. fieldType"
              + " must be system or shared. Duplicate include is 409. Unknown catalog field is"
              + " 404. A shared group whose field set is a parent fieldset is 400 (recreate the"
              + " group via POST /services/sharedfields). Missing type is 404. Local field create"
              + " remains POST .../fields (CD-03).",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Field included (lock is still held)",
            content = @Content(schema = @Schema(implementation = ContentTypeDetail.class))),
        @ApiResponse(
            responseCode = "400",
            description = "Invalid name or fieldType, or the shared group is not include-ready"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(
            responseCode = "404",
            description = "Content type or system/shared field not found"),
        @ApiResponse(
            responseCode = "409",
            description =
                "Field already included, or design lock not held by the current user"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ContentTypeDetail includeField(
      @PathParam("idOrName") String idOrName, ContentTypeField body) {
    try {
      ContentTypeDetail detail =
          requireAdaptor().includeField(uriInfo.getBaseUri(), idOrName, body);
      if (detail == null) {
        throw new WebApplicationException("Content type not found: " + idOrName, 404);
      }
      return detail;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      throw mapWriteFailure(e);
    }
  }

  @DELETE
  @Path("/{idOrName}/fields/include/{fieldName}")
  @Operation(
      summary = "Detach one shared field from a content type",
      description =
          "CD-04. Admin. Detaches one included shared field via"
              + " IPSContentDesignWs.saveContentTypes: the field returns to the shared-field"
              + " excludes and loses its display mapping. Requires a held design-session lock"
              + " (POST .../lock). Does not acquire or release the lock. The shared group stays"
              + " included, so other shared fields on the type are untouched. Origin-local fields"
              + " stay (use DELETE .../fields for local fields). System fields are not detached"
              + " (400). Missing type or field is 404.",
      responses = {
        @ApiResponse(responseCode = "204", description = "Detached (lock is still held)"),
        @ApiResponse(
            responseCode = "400",
            description = "Invalid name, or field is local or system"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Content type or field not found"),
        @ApiResponse(
            responseCode = "409",
            description = "Design lock not held by the current user"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public Response detachSharedField(
      @PathParam("idOrName") String idOrName, @PathParam("fieldName") String fieldName) {
    try {
      Boolean detached =
          requireAdaptor().detachSharedField(uriInfo.getBaseUri(), idOrName, fieldName);
      if (detached == null) {
        throw new WebApplicationException("Content type not found: " + idOrName, 404);
      }
      return Response.noContent().build();
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      throw mapWriteFailure(e);
    }
  }

  @GET
  @Path("/{idOrName}/fields/{fieldName}/controlProperties")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Get field control property values and choice catalog",
      description =
          "CD-07 GET: control parameter name/value pairs and the choice catalog for one field."
              + " No design lock is required. Empty properties means none. choices is omitted when"
              + " none. Choice filter, null-entry, and default-selected round-trip when present."
              + " Jackson root wrap is ContentTypeFieldControlProperties.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(
                    schema = @Schema(implementation = ContentTypeFieldControlProperties.class))),
        @ApiResponse(responseCode = "404", description = "Content type or field not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ContentTypeFieldControlProperties getFieldControlProperties(
      @PathParam("idOrName") String idOrName, @PathParam("fieldName") String fieldName) {
    try {
      ContentTypeFieldControlProperties out =
          requireAdaptor()
              .getFieldControlProperties(uriInfo.getBaseUri(), idOrName, fieldName);
      if (out == null) {
        throw new WebApplicationException("Content type not found: " + idOrName, 404);
      }
      return out;
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @PUT
  @Path("/{idOrName}/fields/{fieldName}/controlProperties")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Replace field control property values and optional choice catalog",
      description =
          "CD-07 PUT: full replace of control parameter values via IPSContentDesignWs"
              + " .saveContentTypes. Requires a held design-session lock (POST .../lock). Does not"
              + " acquire or release the lock. Empty properties clears parameters. choices omitted"
              + " leaves the catalog unchanged; present replaces including filter, null-entry, and"
              + " default-selected; type none clears. Jackson root wrap is"
              + " ContentTypeFieldControlProperties.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Replaced (lock is still held)",
            content =
                @Content(
                    schema = @Schema(implementation = ContentTypeFieldControlProperties.class))),
        @ApiResponse(
            responseCode = "400",
            description = "Missing properties or invalid choice catalog"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Content type or field not found"),
        @ApiResponse(
            responseCode = "409",
            description = "Design lock not held by the current user"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ContentTypeFieldControlProperties replaceFieldControlProperties(
      @PathParam("idOrName") String idOrName,
      @PathParam("fieldName") String fieldName,
      ContentTypeFieldControlProperties body) {
    if (body == null || body.getProperties() == null) {
      throw new WebApplicationException("properties is required", 400);
    }
    try {
      ContentTypeFieldControlProperties out =
          requireAdaptor()
              .replaceFieldControlProperties(
                  uriInfo.getBaseUri(), idOrName, fieldName, body);
      if (out == null) {
        throw new WebApplicationException("Content type not found: " + idOrName, 404);
      }
      return out;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      throw mapWriteFailure(e);
    }
  }

  @GET
  @Path("/{idOrName}/fields/{fieldName}/ruleExpressions")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Get field rule expressions",
      description =
          "CD-05–07 GET: field-level validation, visibility, input/output translation"
              + " expressions, field-validation apply-when, and read-only (editability) rules for"
              + " one field. No design lock is required. Empty lists mean none. Summary strings"
              + " match ContentTypeDetail field rows. Jackson root wrap is"
              + " ContentTypeFieldRuleExpressions.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(schema = @Schema(implementation = ContentTypeFieldRuleExpressions.class))),
        @ApiResponse(responseCode = "404", description = "Content type or field not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ContentTypeFieldRuleExpressions getFieldRuleExpressions(
      @PathParam("idOrName") String idOrName, @PathParam("fieldName") String fieldName) {
    try {
      ContentTypeFieldRuleExpressions out =
          requireAdaptor().getFieldRuleExpressions(uriInfo.getBaseUri(), idOrName, fieldName);
      if (out == null) {
        throw new WebApplicationException("Content type not found: " + idOrName, 404);
      }
      return out;
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @PUT
  @Path("/{idOrName}/fields/{fieldName}/ruleExpressions")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Replace field rule expressions",
      description =
          "CD-05–07 PUT: full replace of field validation, visibility, and input/output"
              + " translation expressions via IPSContentDesignWs.saveContentTypes. Optional"
              + " applyWhen writes field-validation apply-when (empty list clears; omit preserves)."
              + " Optional readOnlyRules writes Workbench field editability rules on the field's"
              + " PSUISet (empty list clears; omit preserves; type=reference is 400). Requires a"
              + " held design-session lock (POST .../lock). Does not acquire or release the lock."
              + " Empty lists clear. Unknown type or field is 404. Conditional variable/value are"
              + " stored as text literals. Invalid operators are 400. Jackson root wrap is"
              + " ContentTypeFieldRuleExpressions.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Replaced (lock is still held)",
            content =
                @Content(schema = @Schema(implementation = ContentTypeFieldRuleExpressions.class))),
        @ApiResponse(
            responseCode = "400",
            description =
                "Missing required lists, invalid rule, or invalid apply-when/readOnlyRules"
                    + " operator"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Content type or field not found"),
        @ApiResponse(
            responseCode = "409",
            description = "Design lock not held by the current user"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ContentTypeFieldRuleExpressions replaceFieldRuleExpressions(
      @PathParam("idOrName") String idOrName,
      @PathParam("fieldName") String fieldName,
      ContentTypeFieldRuleExpressions body) {
    if (body == null
        || body.getValidation() == null
        || body.getVisibility() == null
        || body.getInputTranslation() == null
        || body.getOutputTranslation() == null) {
      throw new WebApplicationException(
          "validation, visibility, inputTranslation, and outputTranslation are required", 400);
    }
    try {
      ContentTypeFieldRuleExpressions out =
          requireAdaptor()
              .replaceFieldRuleExpressions(uriInfo.getBaseUri(), idOrName, fieldName, body);
      if (out == null) {
        throw new WebApplicationException("Content type not found: " + idOrName, 404);
      }
      return out;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      throw mapWriteFailure(e);
    }
  }

  private static NamedObjectRefList asNamedObjectRefList(List<NamedObjectRef> items) {
    if (items instanceof NamedObjectRefList list) {
      return list;
    }
    return new NamedObjectRefList(items);
  }

  /**
   * Map adaptor write failures to HTTP status. Lock conflicts are always 409, including {@link
   * ContentTypeDesignLockException} and {@link IllegalStateException} whose message mentions lock.
   */
  static WebApplicationException mapWriteFailure(Exception e) {
    if (e instanceof ContentTypeDesignLockException) {
      return new WebApplicationException(e.getMessage(), 409);
    }
    if (e instanceof IllegalArgumentException) {
      return new WebApplicationException(e.getMessage(), 400);
    }
    if (e instanceof IllegalStateException) {
      String msg = e.getMessage() != null ? e.getMessage() : "Conflict";
      if (msg.toLowerCase().contains("lock")) {
        return new WebApplicationException(msg, 409);
      }
      return new WebApplicationException(e, 500);
    }
    return new WebApplicationException(e, 500);
  }
}
